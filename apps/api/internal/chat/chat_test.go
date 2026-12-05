package chat

import (
	"fmt"
	"strings"
	"testing"
)

func TestValidateBody(t *testing.T) {
	if b, err := ValidateBody("  hi \n", false); err != nil || b != "hi" {
		t.Fatalf("got %q %v", b, err)
	}
	if _, err := ValidateBody(strings.Repeat("🎮", MaxBodyRunes), false); err != nil {
		t.Fatalf("4000 runes rejected: %v", err)
	}
	for _, bad := range []string{"", "   ", strings.Repeat("a", MaxBodyRunes+1), "a\x00b", "\xff"} {
		if _, err := ValidateBody(bad, false); err == nil {
			t.Errorf("accepted %q", bad[:min(len(bad), 10)])
		}
	}
}

func TestValidateBodyEmptyWithAttachments(t *testing.T) {
	if b, err := ValidateBody("   ", true); err != nil || b != "" {
		t.Fatalf("empty body with attachments: %q %v", b, err)
	}
	if _, err := ValidateBody(strings.Repeat("a", MaxBodyRunes+1), true); err == nil {
		t.Fatal("too long accepted with attachments")
	}
}

func TestValidateAttachmentIDs(t *testing.T) {
	id := "0F8FAD5B-D9CB-469F-A165-70867728950E"
	got, err := validateAttachmentIDs([]string{id})
	if err != nil || got[0] != strings.ToLower(id) {
		t.Fatalf("got %v %v", got, err)
	}
	many := make([]string, MaxAttachments+1)
	for i := range many {
		many[i] = fmt.Sprintf("00000000-0000-4000-8000-%012d", i)
	}
	for name, ids := range map[string][]string{
		"not uuid": {"x"}, "repeat": {id, strings.ToLower(id)}, "too many": many,
	} {
		if _, err := validateAttachmentIDs(ids); err == nil {
			t.Errorf("%s accepted", name)
		}
	}
}
