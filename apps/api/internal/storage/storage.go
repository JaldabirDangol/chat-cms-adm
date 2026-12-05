// Package storage keeps attachment bytes: on local disk (default) or in a private
// DigitalOcean Spaces bucket (STORAGE=spaces). See docs/DECISIONS.md.
package storage

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"

	"lqz/api/internal/config"
	"lqz/api/internal/httpx"
)

// FromConfig returns the store selected by STORAGE.
func FromConfig(cfg *config.Config) (Store, error) {
	if cfg.Storage == "spaces" {
		return NewSpaces(cfg.Spaces), nil
	}
	return NewDisk(cfg.UploadDir)
}

// Store saves and serves files by attachment id.
type Store interface {
	Put(id string, data []byte) error
	// Open returns the file; fs.ErrNotExist if it is missing. Disk files also implement
	// io.Seeker (range requests).
	Open(id string) (io.ReadCloser, error)
	// Delete removes the file; a missing file is not an error.
	Delete(id string) error
}

// Disk stores each file as <dir>/<id[:2]>/<id>, readable only by the API's user.
type Disk struct{ dir string }

// NewDisk creates dir (0700) if needed.
func NewDisk(dir string) (*Disk, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, fmt.Errorf("upload dir: %w", err)
	}
	return &Disk{dir: dir}, nil
}

func (d *Disk) path(id string) (string, error) {
	// Ids are database UUIDs; refuse anything else so a path can never escape dir.
	if !httpx.IsUUID(id) {
		return "", fs.ErrNotExist
	}
	return filepath.Join(d.dir, id[:2], id), nil
}

// Put writes atomically (temp file + rename).
func (d *Disk) Put(id string, data []byte) error {
	p, err := d.path(id)
	if err != nil {
		return errors.New("storage: invalid id")
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(p), ".upload-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name()) // no-op after a successful rename
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), p)
}

// Open opens a stored file.
func (d *Disk) Open(id string) (io.ReadCloser, error) {
	p, err := d.path(id)
	if err != nil {
		return nil, err
	}
	return os.Open(p)
}

// Delete removes a stored file.
func (d *Disk) Delete(id string) error {
	p, err := d.path(id)
	if err != nil {
		return nil
	}
	if err := os.Remove(p); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}
