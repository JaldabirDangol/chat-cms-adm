package users

import "testing"

func TestNormalizeEmail(t *testing.T) {
	if e, err := NormalizeEmail(" Player@Example.COM "); err != nil || e != "player@example.com" {
		t.Fatalf("got %q %v", e, err)
	}
	for _, bad := range []string{"", "x", "a@b", "Name <a@b.com>", "a@@b.com", "a b@c.com"} {
		if _, err := NormalizeEmail(bad); err == nil {
			t.Errorf("accepted %q", bad)
		}
	}
}

func TestRoleFor(t *testing.T) {
	s := NewService(nil, []string{"agent@lqz.test"})
	if s.RoleFor("AGENT@lqz.test") != RoleAgent || s.RoleFor("x@lqz.test") != RoleCustomer {
		t.Fatal("wrong roles")
	}
}

func TestCleanName(t *testing.T) {
	if cleanName("  a   b ", "x@y.z") != "a b" || cleanName("", "lucy@y.z") != "lucy" {
		t.Fatal("cleanName")
	}
}
