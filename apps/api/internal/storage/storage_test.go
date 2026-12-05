package storage

import (
	"errors"
	"io"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"lqz/api/internal/config"
)

const id = "0f8fad5b-d9cb-469f-a165-70867728950e"

func TestDisk(t *testing.T) {
	d, err := NewDisk(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := d.Open(id); !errors.Is(err, fs.ErrNotExist) {
		t.Fatalf("missing: %v", err)
	}
	if err := d.Put(id, []byte("hello")); err != nil {
		t.Fatal(err)
	}
	f, err := d.Open(id)
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(f)
	f.Close()
	if string(b) != "hello" {
		t.Fatalf("got %q", b)
	}
	if _, ok := f.(io.Seeker); !ok {
		t.Error("disk file is not seekable")
	}
	if err := d.Delete(id); err != nil {
		t.Fatal(err)
	}
	if err := d.Delete(id); err != nil {
		t.Fatalf("second delete: %v", err)
	}
	for _, bad := range []string{"../../etc/passwd", "x", ""} {
		if err := d.Put(bad, []byte("x")); err == nil {
			t.Errorf("Put(%q) accepted", bad)
		}
		if _, err := d.Open(bad); err == nil {
			t.Errorf("Open(%q) accepted", bad)
		}
	}
}

// AWS's published SigV4 example (S3 "GET Object" with a Range header).
func TestSignMatchesAWSExample(t *testing.T) {
	req, _ := http.NewRequest("GET", "https://examplebucket.s3.amazonaws.com/test.txt", nil)
	req.Header.Set("Range", "bytes=0-9")
	sign(req, nil, "AKIAIOSFODNN7EXAMPLE", "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", "us-east-1",
		time.Date(2013, 5, 24, 0, 0, 0, 0, time.UTC))
	want := "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, " +
		"SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, " +
		"Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41"
	if got := req.Header.Get("Authorization"); got != want {
		t.Fatalf("Authorization\n got %s\nwant %s", got, want)
	}
}

// Spaces against a fake S3 endpoint: paths, private ACL, signing headers and status mapping.
func TestSpacesRoundTrip(t *testing.T) {
	objects := map[string]string{}
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.Header.Get("Authorization"), "AWS4-HMAC-SHA256 Credential=KEY/") {
			http.Error(w, "unsigned", 403)
			return
		}
		if !strings.HasPrefix(r.Host, "bucket.") {
			http.Error(w, "host "+r.Host, 400)
			return
		}
		switch r.Method {
		case "PUT":
			if r.Header.Get("X-Amz-Acl") != "private" {
				http.Error(w, "acl", 400)
				return
			}
			b, _ := io.ReadAll(r.Body)
			objects[r.URL.Path] = string(b)
		case "GET":
			v, ok := objects[r.URL.Path]
			if !ok {
				http.Error(w, "<Error><Code>NoSuchKey</Code></Error>", 404)
				return
			}
			io.WriteString(w, v)
		case "DELETE":
			delete(objects, r.URL.Path)
			w.WriteHeader(204)
		}
	}))
	defer srv.Close()

	s := NewSpaces(config.SpacesConfig{Endpoint: srv.URL, Region: "sgp1", Bucket: "bucket", Key: "KEY", Secret: "SECRET", Prefix: "attachments/"})
	// Route bucket.<host> to the test server.
	tr := srv.Client().Transport.(*http.Transport).Clone()
	addr := strings.TrimPrefix(srv.URL, "https://")
	s.client = &http.Client{Transport: rewriteHost{addr: addr, next: tr}}

	if err := s.Put(id, []byte("bytes")); err != nil {
		t.Fatal(err)
	}
	if _, ok := objects["/attachments/"+id]; !ok {
		t.Fatalf("stored under %v", objects)
	}
	rc, err := s.Open(id)
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(rc)
	rc.Close()
	if string(b) != "bytes" {
		t.Fatalf("got %q", b)
	}
	if err := s.Delete(id); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Open(id); !errors.Is(err, fs.ErrNotExist) {
		t.Fatalf("after delete: %v", err)
	}
	if _, err := s.Open("../x"); err == nil {
		t.Fatal("bad id accepted")
	}
}

// rewriteHost sends every request to addr while keeping the Host header (virtual-host style).
type rewriteHost struct {
	addr string
	next http.RoundTripper
}

func (r rewriteHost) RoundTrip(req *http.Request) (*http.Response, error) {
	req = req.Clone(req.Context())
	req.Host = req.URL.Host
	req.URL.Host = r.addr
	return r.next.RoundTrip(req)
}
