package chat

import (
	"strings"
	"testing"
)

func TestValidateBody(t *testing.T) {
	if b, err := ValidateBody("  hi \n"); err != nil || b != "hi" {
		t.Fatalf("got %q %v", b, err)
	}
	if _, err := ValidateBody(strings.Repeat("🎮", MaxBodyRunes)); err != nil {
		t.Fatalf("4000 runes rejected: %v", err)
	}
	for _, bad := range []string{"", "   ", strings.Repeat("a", MaxBodyRunes+1), "a\x00b", "\xff"} {
		if _, err := ValidateBody(bad); err == nil {
			t.Errorf("accepted %q", bad[:min(len(bad), 10)])
		}
	}
}
