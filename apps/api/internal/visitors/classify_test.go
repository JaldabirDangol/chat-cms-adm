package visitors

import "testing"

func str(s *string) string {
	if s == nil {
		return "-"
	}
	return *s
}

func TestCountry(t *testing.T) {
	for zone, want := range map[string]string{
		"Asia/Kathmandu": "NP", "Asia/Katmandu": "NP", "Asia/Calcutta": "IN", "America/New_York": "US",
		"Europe/Oslo": "NO", "UTC": "-", "": "-", "Nowhere/City": "-", "#": "-",
	} {
		if got := str(Country(zone)); got != want {
			t.Errorf("%q: %s, want %s", zone, got, want)
		}
	}
}

func TestParseAgent(t *testing.T) {
	for _, c := range []struct{ ua, device, browser, os string }{
		{"Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36", "mobile", "Chrome", "Android"},
		{"Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Safari/537.36", "tablet", "Samsung Internet", "Android"},
		{"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", "mobile", "Safari", "iOS"},
		{"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/480.0.0]", "mobile", "Facebook app", "iOS"},
		{"Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 Instagram 350.0.0", "mobile", "Instagram app", "Android"},
		{"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0", "desktop", "Edge", "Windows"},
		{"Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0", "desktop", "Firefox", "Linux"},
		{"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15", "desktop", "Safari", "macOS"},
		{"something else", "desktop", "-", "-"},
	} {
		a := ParseAgent(c.ua)
		if a.Device != c.device || str(a.Browser) != c.browser || str(a.OS) != c.os {
			t.Errorf("%s: %s %s %s", c.ua, a.Device, str(a.Browser), str(a.OS))
		}
		if IsBot(c.ua) {
			t.Errorf("taken for a bot: %s", c.ua)
		}
	}
	for _, ua := range []string{"", "curl/8.5.0", "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
		"facebookexternalhit/1.1", "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/140.0.0.0 Safari/537.36"} {
		if !IsBot(ua) {
			t.Errorf("not taken for a bot: %q", ua)
		}
	}
	if IsBot("Mozilla/5.0 (Linux; Android 11; CUBOT KINGKONG) Chrome/130.0.0.0 Mobile Safari/537.36") {
		t.Error("a CUBOT phone is not a bot")
	}
}

func TestSource(t *testing.T) {
	for ref, want := range map[string]string{
		"":                                      "-",
		"https://www.google.com/search?q=x":     "google.com",
		"https://l.facebook.com/l.php?u=secret": "facebook.com",
		"https://lm.facebook.com/":              "facebook.com",
		"https://m.me/lqz":                      "m.me",
		"https://t.co/abc":                      "t.co",
		"https://www.lqz.test/about":            "-",
		"https://accounts.google.com/o/oauth2":  "-",
		"android-app://com.facebook.katana/":    "-",
		"javascript:alert(1)":                   "-",
		"https://exa mple.com/":                 "-",
	} {
		if got := str(Source(ref, "https://lqz.test")); got != want {
			t.Errorf("%q: %s, want %s", ref, got, want)
		}
	}
}
