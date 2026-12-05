package media

import (
	"bytes"
	"encoding/binary"
	"hash/crc32"
	"image"
	"image/color"
	"image/gif"
	"image/jpeg"
	"image/png"
	"strings"
	"testing"
)

func testImage() image.Image {
	img := image.NewRGBA(image.Rect(0, 0, 4, 3))
	img.Set(1, 1, color.RGBA{255, 0, 0, 255})
	return img
}

func jpegBytes(t *testing.T) []byte {
	var b bytes.Buffer
	if err := jpeg.Encode(&b, testImage(), nil); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

// exifSegment builds an APP1 EXIF segment (little endian) with orientation and a fake GPS
// marker string so the test can check that it is gone.
func exifSegment(orientation uint16) []byte {
	le := binary.LittleEndian
	tiff := []byte("II\x2a\x00\x08\x00\x00\x00")
	tiff = le.AppendUint16(tiff, 2) // two entries
	// orientation
	tiff = le.AppendUint16(tiff, 0x0112)
	tiff = le.AppendUint16(tiff, 3)
	tiff = le.AppendUint32(tiff, 1)
	tiff = le.AppendUint16(tiff, orientation)
	tiff = append(tiff, 0, 0)
	// make (ASCII), value inline is too short, so point at trailing data
	tiff = le.AppendUint16(tiff, 0x010F)
	tiff = le.AppendUint16(tiff, 2)
	tiff = le.AppendUint32(tiff, 12)
	tiff = le.AppendUint32(tiff, uint32(len(tiff)+4+4))
	tiff = append(tiff, 0, 0, 0, 0)
	tiff = append(tiff, []byte("SECRETGPS\x00\x00\x00")...)
	payload := append([]byte("Exif\x00\x00"), tiff...)
	seg := []byte{0xFF, 0xE1}
	seg = binary.BigEndian.AppendUint16(seg, uint16(len(payload)+2))
	return append(seg, payload...)
}

func TestStripJPEGKeepsOrientationOnly(t *testing.T) {
	src := jpegBytes(t)
	withExif := append(append(append([]byte{}, src[:2]...), exifSegment(6)...), src[2:]...)
	comment := []byte{0xFF, 0xFE, 0x00, 0x08, 'S', 'E', 'C', 'R', 'E', 'T'}
	withExif = append(append(append([]byte{}, withExif[:2]...), comment...), withExif[2:]...)

	f, err := Inspect(withExif)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(f.Data, []byte("SECRET")) {
		t.Fatal("metadata survived")
	}
	if got := exifOrientationOf(f.Data); got != 6 {
		t.Fatalf("orientation %d, want 6", got)
	}
	if f.Kind != KindImage || f.ContentType != "image/jpeg" || *f.Width != 4 || *f.Height != 3 {
		t.Fatalf("got %+v", f)
	}
	if _, err := jpeg.Decode(bytes.NewReader(f.Data)); err != nil {
		t.Fatalf("stripped jpeg does not decode: %v", err)
	}
	// Orientation 1 (normal) needs no EXIF at all.
	plain := append(append(append([]byte{}, src[:2]...), exifSegment(1)...), src[2:]...)
	out, err := StripJPEG(plain)
	if err != nil || bytes.Contains(out, []byte("Exif")) {
		t.Fatalf("orientation 1 kept EXIF: %v", err)
	}
}

func exifOrientationOf(data []byte) uint16 {
	i := bytes.Index(data, []byte("Exif\x00\x00"))
	if i < 0 {
		return 0
	}
	return exifOrientation(data[i+6:])
}

func pngChunk(typ string, data []byte) []byte {
	c := binary.BigEndian.AppendUint32(nil, uint32(len(data)))
	c = append(c, typ...)
	c = append(c, data...)
	return binary.BigEndian.AppendUint32(c, crc32.ChecksumIEEE(c[4:]))
}

func TestStripPNG(t *testing.T) {
	var b bytes.Buffer
	if err := png.Encode(&b, testImage()); err != nil {
		t.Fatal(err)
	}
	src := b.Bytes()
	// Insert text and eXIf chunks after IHDR (8 signature + 25 IHDR).
	meta := append(pngChunk("tEXt", []byte("Comment\x00SECRET")), pngChunk("eXIf", []byte("MM\x00\x2aSECRET"))...)
	in := append(append(append([]byte{}, src[:33]...), meta...), src[33:]...)
	f, err := Inspect(in)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(f.Data, []byte("SECRET")) {
		t.Fatal("png metadata survived")
	}
	if _, err := png.Decode(bytes.NewReader(f.Data)); err != nil {
		t.Fatal(err)
	}
	// Corrupt CRC → rejected.
	bad := append([]byte{}, in...)
	bad[40] ^= 0xFF
	if _, err := Inspect(bad); err == nil {
		t.Fatal("corrupt png accepted")
	}
}

func TestStripWebP(t *testing.T) {
	chunk := func(typ string, data []byte) []byte {
		c := append([]byte(typ), binary.LittleEndian.AppendUint32(nil, uint32(len(data)))...)
		c = append(c, data...)
		if len(data)%2 == 1 {
			c = append(c, 0)
		}
		return c
	}
	vp8x := make([]byte, 10)
	vp8x[0] = 0x08 | 0x04 | 0x10 // EXIF, XMP, alpha
	body := append([]byte("WEBP"), chunk("VP8X", vp8x)...)
	body = append(body, chunk("VP8L", []byte{0x2f, 1, 2, 3, 4})...)
	body = append(body, chunk("EXIF", []byte("SECRET-EXIF"))...)
	body = append(body, chunk("XMP ", []byte("SECRET-XMP"))...)
	in := append([]byte("RIFF"), binary.LittleEndian.AppendUint32(nil, uint32(len(body)))...)
	in = append(in, body...)

	f, err := Inspect(in)
	if err != nil {
		t.Fatal(err)
	}
	if f.ContentType != "image/webp" || f.Width != nil {
		t.Fatalf("got %+v", f)
	}
	if bytes.Contains(f.Data, []byte("SECRET")) {
		t.Fatal("webp metadata survived")
	}
	if got := binary.LittleEndian.Uint32(f.Data[4:8]); int(got) != len(f.Data)-8 {
		t.Fatalf("RIFF size %d, len %d", got, len(f.Data))
	}
	if flags := f.Data[20]; flags != 0x10 {
		t.Fatalf("VP8X flags %#x", flags)
	}
}

func TestInspectAllowlist(t *testing.T) {
	var g bytes.Buffer
	if err := gif.Encode(&g, testImage(), nil); err != nil {
		t.Fatal(err)
	}
	ok := map[string][]byte{
		"application/pdf":           []byte("%PDF-1.7\n..."),
		"text/plain; charset=utf-8": []byte("order #123\nthanks"),
		"application/zip":           []byte("PK\x03\x04rest"),
		"image/gif":                 g.Bytes(),
	}
	for want, data := range ok {
		f, err := Inspect(data)
		if err != nil || f.ContentType != want {
			t.Errorf("%s: %q %v", want, f.ContentType, err)
		}
	}
	for name, data := range map[string][]byte{
		"empty":       nil,
		"html":        []byte("<!DOCTYPE html><script>alert(1)</script>"),
		"svg":         []byte(`<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><script/></svg>`),
		"exe":         []byte("MZ\x90\x00\x03\x00\x00\x00"),
		"bare svg":    []byte(`  <svg xmlns="http://www.w3.org/2000/svg"></svg>`),
		"binary junk": {0, 1, 2, 3, 0xff, 0xfe},
	} {
		if _, err := Inspect(data); err != ErrNotAllowed {
			t.Errorf("%s: %v, want ErrNotAllowed", name, err)
		}
	}
	// A "JPEG" that is only a magic number is malformed, not silently accepted.
	if _, err := Inspect([]byte("\xff\xd8\xff\xe0garbage")); err != ErrMalformed {
		t.Errorf("fake jpeg: %v", err)
	}
}

func TestCleanName(t *testing.T) {
	for in, want := range map[string]string{
		"photo.jpg":                       "photo.jpg",
		"../../etc/passwd":                "passwd",
		`C:\Users\me\receipt.pdf`:         "receipt.pdf",
		"":                                "file",
		"..":                              "file",
		"a\x00b\u202ec.txt":               "abc.txt",
		"  spaced.png  ":                  "spaced.png",
		strings.Repeat("x", 300) + ".pdf": strings.Repeat("x", 196) + ".pdf",
	} {
		if got := CleanName(in); got != want {
			t.Errorf("CleanName(%q) = %q, want %q", in, got, want)
		}
	}
}
