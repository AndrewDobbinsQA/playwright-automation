"""Extract exactly one bounded, standardised evidence/inventory pair.

The caller verifies the archive's GitHub digest before invoking this helper.
No archive-supplied path is passed to an extraction API.
"""
import re
import stat
import sys
import zipfile
from pathlib import Path

MAX_FILE_BYTES = 16 * 1024 * 1024
MAX_ZIP_BYTES = 32 * 1024 * 1024
ID = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}\.json")


def unpack(archive, destination):
    if (
        not archive.is_file()
        or archive.is_symlink()
        or archive.stat().st_size > MAX_ZIP_BYTES
        or not destination.is_dir()
        or destination.is_symlink()
        or any(destination.iterdir())
    ):
        raise ValueError("Unsafe artifact or destination")

    with zipfile.ZipFile(archive) as zipped:
        entries = zipped.infolist()
        if not 2 <= len(entries) <= 3:
            raise ValueError("Unexpected archive entries")
        files = {}
        directory_seen = False
        for entry in entries:
            name = entry.filename
            mode = entry.external_attr >> 16
            if entry.orig_filename != name or entry.flag_bits & 1 or stat.S_ISLNK(mode):
                raise ValueError("Unsupported ZIP entry")
            if name == "inventories/" and entry.is_dir() and not directory_seen:
                directory_seen = True
                continue
            if (
                entry.is_dir()
                or name in files
                or entry.file_size <= 0
                or entry.file_size > MAX_FILE_BYTES
                or (stat.S_IFMT(mode) not in (0, stat.S_IFREG))
            ):
                raise ValueError("Unsafe ZIP entry")
            if not (ID.fullmatch(name) or
                    (name.startswith("inventories/") and
                     ID.fullmatch(name[len("inventories/"):]))):
                raise ValueError("Unexpected ZIP entry")
            files[name] = entry

        names = [name for name in files if ID.fullmatch(name)]
        if len(names) != 1 or set(files) != {names[0], "inventories/" + names[0]}:
            raise ValueError("Mismatched evidence and inventory")
        filename = names[0]
        contents = {}
        for name, entry in files.items():
            with zipped.open(entry) as stream:
                data = stream.read(MAX_FILE_BYTES + 1)
                if len(data) != entry.file_size or len(data) > MAX_FILE_BYTES:
                    raise ValueError("Invalid uncompressed file length")
            contents[name] = data

    (destination / "inventories").mkdir()
    for name, data in contents.items():
        with (destination / name).open("xb") as stream:
            stream.write(data)
    return filename[:-5]


if __name__ == "__main__":
    try:
        if len(sys.argv) != 3:
            raise ValueError("Expected archive and empty destination")
        print(unpack(Path(sys.argv[1]), Path(sys.argv[2])))
    except (ValueError, OSError, RuntimeError, zipfile.BadZipFile, NotImplementedError):
        print("Rejected execution evidence archive", file=sys.stderr)
        sys.exit(1)
