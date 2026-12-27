"""Safely extract one standardised pair or one isolated regression bundle.

The trusted caller verifies the GitHub digest and selects the payload kind.
No archive-supplied path is passed to a ZIP extraction API.
"""
import re
import stat
import sys
import zipfile
from pathlib import Path

MAX_FILE_BYTES = 16 * 1024 * 1024
MAX_ZIP_BYTES = 32 * 1024 * 1024
ID = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}\.json")
REGRESSION_ID = re.compile(
    r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.json"
)


def pair_names(files):
    names = [name for name in files if ID.fullmatch(name)]
    if len(names) != 1 or set(files) != {names[0], "inventories/" + names[0]}:
        raise ValueError("Mismatched evidence and inventory")
    return names[0]


def regression_names(files):
    manifests = [
        name[len("regressions/"):]
        for name in files
        if name.startswith("regressions/") and REGRESSION_ID.fullmatch(name[len("regressions/"):])
    ]
    if len(manifests) != 1:
        raise ValueError("Expected one regression manifest")
    filename = manifests[0]
    pairs = [name for name in files if REGRESSION_ID.fullmatch(name)]
    expected = {"regressions/" + filename, "regressions/plans/" + filename}
    if filename in pairs or len(pairs) > 2:
        raise ValueError("Invalid regression components")
    for name in pairs:
        expected.update({name, "inventories/" + name})
    if set(files) != expected:
        raise ValueError("Mismatched regression documents")
    return filename


def unpack(archive, destination, coordinated=False):
    if (
        not archive.is_file()
        or archive.is_symlink()
        or archive.stat().st_size > MAX_ZIP_BYTES
        or not destination.is_dir()
        or destination.is_symlink()
        or any(destination.iterdir())
    ):
        raise ValueError("Unsafe artifact or destination")

    allowed_directories = {"inventories/"}
    if coordinated:
        allowed_directories.update({"regressions/", "regressions/plans/"})

    with zipfile.ZipFile(archive) as zipped:
        entries = zipped.infolist()
        if not 2 <= len(entries) <= (9 if coordinated else 3):
            raise ValueError("Unexpected archive entries")
        files = {}
        directories = set()
        total_size = 0
        for entry in entries:
            name = entry.filename
            mode = entry.external_attr >> 16
            if entry.orig_filename != name or entry.flag_bits & 1 or stat.S_ISLNK(mode):
                raise ValueError("Unsupported ZIP entry")
            if (
                name in allowed_directories
                and entry.is_dir()
                and stat.S_IFMT(mode) in (0, stat.S_IFDIR)
                and entry.file_size == 0
                and name not in directories
            ):
                directories.add(name)
                continue
            if (
                entry.is_dir()
                or name in files
                or entry.file_size <= 0
                or entry.file_size > MAX_FILE_BYTES
                or stat.S_IFMT(mode) not in (0, stat.S_IFREG)
            ):
                raise ValueError("Unsafe ZIP entry")
            total_size += entry.file_size
            if total_size > MAX_ZIP_BYTES:
                raise ValueError("Uncompressed artifact exceeds aggregate limit")
            files[name] = entry

        # Every file path is now matched to a fixed directory and validated ID,
        # before opening or writing any archive member.
        filename = regression_names(files) if coordinated else pair_names(files)
        contents = {}
        for name, entry in files.items():
            with zipped.open(entry) as stream:
                data = stream.read(MAX_FILE_BYTES + 1)
                if len(data) != entry.file_size or len(data) > MAX_FILE_BYTES:
                    raise ValueError("Invalid uncompressed file length")
            contents[name] = data

    if coordinated:
        (destination / "regressions" / "plans").mkdir(parents=True)
        if "inventories/" in directories or any(name.startswith("inventories/") for name in contents):
            (destination / "inventories").mkdir()
    else:
        (destination / "inventories").mkdir()
    for name, data in contents.items():
        with (destination / name).open("xb") as stream:
            stream.write(data)
    return filename[:-5]


if __name__ == "__main__":
    try:
        if len(sys.argv) not in (3, 4) or (len(sys.argv) == 4 and sys.argv[3] != "full-regression"):
            raise ValueError("Expected archive, empty destination and optional full-regression kind")
        print(unpack(Path(sys.argv[1]), Path(sys.argv[2]), len(sys.argv) == 4))
    except (ValueError, OSError, RuntimeError, zipfile.BadZipFile, NotImplementedError):
        print("Rejected execution evidence archive", file=sys.stderr)
        sys.exit(1)
