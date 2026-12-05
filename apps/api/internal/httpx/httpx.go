// Package httpx holds small HTTP helpers shared by handlers: JSON responses, the error
// envelope from the API contract, strict JSON request decoding and request IDs.
package httpx

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"strings"
)

// MaxBodyBytes limits JSON request bodies.
const MaxBodyBytes = 64 << 10

// Error codes from the contract.
const (
	CodeUnauthorized = "unauthorized"
	CodeForbidden    = "forbidden"
	CodeNotFound     = "not_found"
	CodeValidation   = "validation"
	CodeBadRequest   = "bad_request"
	CodeRateLimited  = "rate_limited"
	CodeConflict     = "conflict"
	CodeInternal     = "internal"
)

// Error is an API error with an HTTP status. Services return it for expected failures.
type Error struct {
	Status  int
	Code    string
	Message string
}

func (e *Error) Error() string { return e.Code + ": " + e.Message }

// Errorf builds an *Error.
func Errorf(status int, code, format string, args ...any) *Error {
	return &Error{Status: status, Code: code, Message: fmt.Sprintf(format, args...)}
}

// Common errors.
var (
	ErrUnauthorized = &Error{http.StatusUnauthorized, CodeUnauthorized, "Sign in required."}
	ErrForbidden    = &Error{http.StatusForbidden, CodeForbidden, "You do not have access to this resource."}
	ErrNotFound     = &Error{http.StatusNotFound, CodeNotFound, "Not found."}
)

// Validation returns a 422 error.
func Validation(format string, args ...any) *Error {
	return Errorf(http.StatusUnprocessableEntity, CodeValidation, format, args...)
}

// BadRequest returns a 400 error.
func BadRequest(format string, args ...any) *Error {
	return Errorf(http.StatusBadRequest, CodeBadRequest, format, args...)
}

// JSON writes v with the given status.
func JSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

type errorBody struct {
	Error struct {
		Code    string `json:"code"`
		Message string `json:"message"`
	} `json:"error"`
}

// WriteError writes err as the contract error envelope. Unknown errors become 500 and are
// reported through logErr (the message is not leaked to the client).
func WriteError(w http.ResponseWriter, r *http.Request, err error, logErr func(*http.Request, error)) {
	var e *Error
	if !errors.As(err, &e) {
		if logErr != nil {
			logErr(r, err)
		}
		e = &Error{http.StatusInternalServerError, CodeInternal, "Something went wrong. Please try again."}
	}
	var b errorBody
	b.Error.Code, b.Error.Message = e.Code, e.Message
	JSON(w, e.Status, b)
}

// Decode reads a JSON body into dst: Content-Type must be JSON, the body is limited to
// MaxBodyBytes, unknown fields and trailing data are rejected.
func Decode(w http.ResponseWriter, r *http.Request, dst any) error {
	mt, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if mt != "application/json" {
		return BadRequest("Content-Type must be application/json.")
	}
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		var mbe *http.MaxBytesError
		switch {
		case errors.As(err, &mbe):
			return Errorf(http.StatusRequestEntityTooLarge, CodeBadRequest, "Request body is too large.")
		case errors.Is(err, io.EOF):
			return BadRequest("Request body is empty.")
		case strings.HasPrefix(err.Error(), "json: unknown field"):
			return BadRequest("Unknown field %s.", strings.TrimPrefix(err.Error(), "json: unknown field "))
		default:
			return BadRequest("Malformed JSON.")
		}
	}
	if dec.More() {
		return BadRequest("Request body must contain a single JSON object.")
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return BadRequest("Request body must contain a single JSON object.")
	}
	return nil
}

// IsUUID reports whether s is a canonical (8-4-4-4-12 hex) UUID.
func IsUUID(s string) bool {
	if len(s) != 36 {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		switch i {
		case 8, 13, 18, 23:
			if c != '-' {
				return false
			}
		default:
			if !(c >= '0' && c <= '9' || c >= 'a' && c <= 'f' || c >= 'A' && c <= 'F') {
				return false
			}
		}
	}
	return true
}

type requestIDKey struct{}

// RequestID assigns each request an ID (X-Request-ID response header, available via GetRequestID).
// An incoming X-Request-ID is reused when it looks sane, so a proxy can correlate logs.
func RequestID(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := r.Header.Get("X-Request-ID")
		if !saneID(id) {
			b := make([]byte, 8)
			_, _ = rand.Read(b)
			id = hex.EncodeToString(b)
		}
		w.Header().Set("X-Request-ID", id)
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), requestIDKey{}, id)))
	})
}

// GetRequestID returns the request ID set by RequestID.
func GetRequestID(ctx context.Context) string {
	id, _ := ctx.Value(requestIDKey{}).(string)
	return id
}

func saneID(s string) bool {
	if s == "" || len(s) > 64 {
		return false
	}
	for _, c := range s {
		if !(c >= '0' && c <= '9' || c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c == '-' || c == '_' || c == '.') {
			return false
		}
	}
	return true
}
