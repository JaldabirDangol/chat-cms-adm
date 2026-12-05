// Package media inspects uploaded files: it sniffs the real type, rejects anything outside the
// allowlist, removes privacy-sensitive image metadata and reads image dimensions.
// Contract: docs/api/attachments-v1.md.
package media

import (
	"bytes"
	"encoding/binary"
	"errors"
	"hash/crc32"
	"image"
	_ "image/gif" // register decoders for DecodeConfig
	_ "image/jpeg"
	_ "image/png"
	"net/http"
	"path"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Kinds of attachment.
const (
	KindImage = "image"
	KindFile  = "file"
)

// MaxNameRunes is the longest stored file name.
const MaxNameRunes = 200

// allowed maps sniffed content types to their kind.
var allowed = map[string]string{
	"image/jpeg":      KindImage,
	"image/png":       KindImage,
	"image/gif":       KindImage,
	"image/webp":      KindImage,
	"application/pdf": KindFile,
	"text/plain":      KindFile,
	"application/zip": KindFile,
}

// ErrNotAllowed is returned for file types outside the allowlist.
var ErrNotAllowed = errors.New("file type not allowed")

// ErrMalformed is returned when an image claims a type but its structure is broken.
var ErrMalformed = errors.New("malformed image")

// File is an inspected, cleaned upload.
type File struct {
	Kind          string
	ContentType   string
	Data          []byte // with metadata removed
	Width, Height *int32
}

// Inspect sniffs data, checks the allowlist, strips image metadata and reads dimensions.
func Inspect(data []byte) (File, error) {
	if len(data) == 0 {
		return File{}, ErrNotAllowed
	}
	ct := http.DetectContentType(data)
	base, _, _ := strings.Cut(ct, ";")
	kind, ok := allowed[base]
	if !ok {
		return File{}, ErrNotAllowed
	}
	if base != "text/plain" { // text keeps the charset DetectContentType found
		ct = base
	} else if looksLikeMarkup(data) {
		return File{}, ErrNotAllowed // SVG/XML/HTML that the sniffer calls text
	}
	f := File{Kind: kind, ContentType: ct, Data: data}
	var err error
	switch base {
	case "image/jpeg":
		f.Data, err = StripJPEG(data)
	case "image/png":
		f.Data, err = StripPNG(data)
	case "image/webp":
		f.Data, err = StripWebP(data)
	}
	if err != nil {
		return File{}, err
	}
	if kind == KindImage && base != "image/webp" {
		cfg, _, err := image.DecodeConfig(bytes.NewReader(f.Data))
		if err != nil {
			return File{}, ErrMalformed
		}
		w, h := int32(cfg.Width), int32(cfg.Height)
		f.Width, f.Height = &w, &h
	}
	return f, nil
}

// looksLikeMarkup reports whether text starts like an SVG, XML or HTML document.
func looksLikeMarkup(data []byte) bool {
	head := bytes.TrimLeft(data[:min(len(data), 512)], "\xef\xbb\xbf \t\r\n")
	head = bytes.ToLower(head)
	for _, p := range []string{"<svg", "<?xml", "<!doctype", "<html", "<script", "<!--"} {
		if bytes.HasPrefix(head, []byte(p)) {
			return true
		}
	}
	return false
}

// CleanName turns an uploaded file name into a safe display name: no path, no control or
// format characters, at most MaxNameRunes runes; "file" when nothing is left.
func CleanName(name string) string {
	name = strings.ReplaceAll(name, `\`, "/")
	name = path.Base(name)
	if !utf8.ValidString(name) {
		name = strings.ToValidUTF8(name, "")
	}
	name = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || unicode.Is(unicode.Cf, r) {
			return -1
		}
		return r
	}, name)
	name = strings.TrimSpace(name)
	if name == "" || name == "." || name == "/" || name == ".." {
		return "file"
	}
	if utf8.RuneCountInString(name) > MaxNameRunes {
		ext := path.Ext(name)
		if utf8.RuneCountInString(ext) > 20 {
			ext = ""
		}
		r := []rune(strings.TrimSuffix(name, ext))
		name = string(r[:MaxNameRunes-utf8.RuneCountInString(ext)]) + ext
	}
	return name
}

// --- JPEG -------------------------------------------------------------------

// StripJPEG removes EXIF (keeping only the orientation tag), XMP and Photoshop/IPTC segments
// from a JPEG. Everything from the start-of-scan marker on is copied unchanged.
func StripJPEG(data []byte) ([]byte, error) {
	if len(data) < 4 || data[0] != 0xFF || data[1] != 0xD8 {
		return nil, ErrMalformed
	}
	out := make([]byte, 0, len(data))
	out = append(out, 0xFF, 0xD8)
	i := 2
	orientationWritten := false
	for {
		if i+4 > len(data) || data[i] != 0xFF {
			return nil, ErrMalformed
		}
		marker := data[i+1]
		if marker == 0xFF { // fill byte
			i++
			continue
		}
		if marker == 0xD8 || (marker >= 0xD0 && marker <= 0xD7) || marker == 0x01 {
			out = append(out, data[i], marker)
			i += 2
			continue
		}
		if marker == 0xD9 { // end of image before any scan
			return nil, ErrMalformed
		}
		n := int(binary.BigEndian.Uint16(data[i+2 : i+4]))
		if n < 2 || i+2+n > len(data) {
			return nil, ErrMalformed
		}
		seg := data[i : i+2+n]
		payload := seg[4:]
		if marker == 0xDA { // start of scan: the rest is image data
			out = append(out, data[i:]...)
			return out, nil
		}
		switch {
		case marker == 0xE1 && bytes.HasPrefix(payload, []byte("Exif\x00\x00")):
			if o := exifOrientation(payload[6:]); o > 1 && o <= 8 && !orientationWritten {
				out = append(out, orientationSegment(o)...)
				orientationWritten = true
			}
		case marker == 0xE1: // XMP and other APP1 payloads
		case marker == 0xED: // Photoshop IRB / IPTC
		case marker == 0xFE: // comment
		default:
			out = append(out, seg...)
		}
		i += 2 + n
	}
}

// exifOrientation reads tag 0x0112 from IFD0 of a TIFF structure; 0 if absent or malformed.
func exifOrientation(t []byte) uint16 {
	if len(t) < 8 {
		return 0
	}
	var bo binary.ByteOrder
	switch string(t[:2]) {
	case "II":
		bo = binary.LittleEndian
	case "MM":
		bo = binary.BigEndian
	default:
		return 0
	}
	if bo.Uint16(t[2:4]) != 42 {
		return 0
	}
	off := int(bo.Uint32(t[4:8]))
	if off < 8 || off+2 > len(t) {
		return 0
	}
	count := int(bo.Uint16(t[off : off+2]))
	for k := 0; k < count; k++ {
		e := off + 2 + 12*k
		if e+12 > len(t) {
			return 0
		}
		if bo.Uint16(t[e:e+2]) == 0x0112 && bo.Uint16(t[e+2:e+4]) == 3 {
			return bo.Uint16(t[e+8 : e+10])
		}
	}
	return 0
}

// orientationSegment is a minimal APP1 EXIF segment holding only the orientation tag.
func orientationSegment(o uint16) []byte {
	payload := []byte("Exif\x00\x00MM\x00\x2a\x00\x00\x00\x08" + // TIFF header, IFD0 at 8
		"\x00\x01" + // one entry
		"\x01\x12\x00\x03\x00\x00\x00\x01") // orientation, SHORT, count 1
	payload = binary.BigEndian.AppendUint16(payload, o)
	payload = append(payload, 0, 0, 0, 0, 0, 0) // value padding, next IFD = 0
	seg := []byte{0xFF, 0xE1}
	seg = binary.BigEndian.AppendUint16(seg, uint16(len(payload)+2))
	return append(seg, payload...)
}

// --- PNG --------------------------------------------------------------------

var pngSignature = []byte("\x89PNG\r\n\x1a\n")

// pngDropped are metadata chunks removed from PNGs (EXIF and free-text).
var pngDropped = map[string]bool{"eXIf": true, "tEXt": true, "zTXt": true, "iTXt": true}

// StripPNG removes eXIf and text chunks. Chunks are validated (lengths and CRCs).
func StripPNG(data []byte) ([]byte, error) {
	if !bytes.HasPrefix(data, pngSignature) {
		return nil, ErrMalformed
	}
	out := make([]byte, 0, len(data))
	out = append(out, pngSignature...)
	i := len(pngSignature)
	for i < len(data) {
		if i+12 > len(data) {
			return nil, ErrMalformed
		}
		n := int(binary.BigEndian.Uint32(data[i : i+4]))
		if n < 0 || n > len(data) || i+12+n > len(data) {
			return nil, ErrMalformed
		}
		typ := string(data[i+4 : i+8])
		chunk := data[i : i+12+n]
		if crc32.ChecksumIEEE(chunk[4:8+n]) != binary.BigEndian.Uint32(chunk[8+n:]) {
			return nil, ErrMalformed
		}
		if !pngDropped[typ] {
			out = append(out, chunk...)
		}
		i += 12 + n
		if typ == "IEND" {
			return out, nil
		}
	}
	return nil, ErrMalformed
}

// --- WebP -------------------------------------------------------------------

// StripWebP removes EXIF and XMP chunks and clears their flags in the VP8X header.
func StripWebP(data []byte) ([]byte, error) {
	if len(data) < 12 || string(data[:4]) != "RIFF" || string(data[8:12]) != "WEBP" {
		return nil, ErrMalformed
	}
	end := 8 + int(binary.LittleEndian.Uint32(data[4:8]))
	if end > len(data) || end < 12 {
		return nil, ErrMalformed
	}
	out := make([]byte, 12, len(data))
	copy(out, data[:12])
	i := 12
	for i < end {
		if i+8 > end {
			return nil, ErrMalformed
		}
		typ := string(data[i : i+4])
		n := int(binary.LittleEndian.Uint32(data[i+4 : i+8]))
		padded := n + n%2
		if n < 0 || i+8+n > end {
			return nil, ErrMalformed
		}
		next := min(i+8+padded, end)
		switch typ {
		case "EXIF", "XMP ":
		case "VP8X":
			chunk := append([]byte(nil), data[i:next]...)
			if n >= 1 {
				chunk[8] &^= 0x08 | 0x04 // EXIF and XMP present flags
			}
			out = append(out, chunk...)
		default:
			out = append(out, data[i:next]...)
		}
		i = next
	}
	binary.LittleEndian.PutUint32(out[4:8], uint32(len(out)-8))
	return out, nil
}
