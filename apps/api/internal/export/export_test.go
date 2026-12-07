package export

import (
	"strings"
	"testing"
)

func TestWriter(t *testing.T) {
	var b strings.Builder
	w := NewWriter(&b)
	_ = w.Write([]string{"name", "note"})
	_ = w.Write([]string{"=HYPERLINK(\"x\")", "a, \"quoted\"\nline"})
	_ = w.Write([]string{"-5", "@sum", "+1", "fine"})
	w.Flush()
	if err := w.Error(); err != nil {
		t.Fatal(err)
	}
	want := "\uFEFFname,note\r\n" +
		"\"'=HYPERLINK(\"\"x\"\")\",\"a, \"\"quoted\"\"\r\nline\"\r\n" +
		"'-5,'@sum,'+1,fine\r\n"
	if b.String() != want {
		t.Fatalf("got %q\nwant %q", b.String(), want)
	}
}
