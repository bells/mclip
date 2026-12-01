"""Deterministic POSIX regression using two real mclip-cli processes."""

import argparse
import json
import os
from pathlib import Path
import select
import subprocess
import tempfile
import time


def check(binary, history_path):
    cli = [binary, "--history-path", str(history_path)]
    text_a = "synthetic delayed writer"
    text_b = "synthetic intervening writer"
    read_fd, write_fd = os.pipe()
    try:
        # Queue before starting A so an empty pipe proves A consumed the bytes.
        os.write(write_fd, text_a.encode())
        with subprocess.Popen(
            [*cli, "add", "--json"], stdin=read_fd,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        ) as writer:
            try:
                deadline = time.monotonic() + 5
                while select.select([read_fd], [], [], 0)[0]:
                    if writer.poll() is not None or time.monotonic() >= deadline:
                        raise RuntimeError("writer A did not reach the stdin read boundary")
                    time.sleep(0.005)
                subprocess.run(
                    [*cli, "add", "--json", text_b],
                    check=True, capture_output=True, timeout=5,
                )
                if writer.poll() is not None:
                    raise RuntimeError("writer A exited before stdin EOF")
                os.close(write_fd)
                write_fd = None
                _, error = writer.communicate(timeout=5)
                if writer.returncode != 0:
                    raise RuntimeError(f"writer A failed: {error.decode()}")
            finally:
                if writer.poll() is None:
                    writer.kill()
                    writer.communicate()
    finally:
        os.close(read_fd)
        if write_fd is not None:
            os.close(write_fd)

    result = subprocess.run(
        [*cli, "list", "--limit", "2", "--json"],
        check=True, capture_output=True, timeout=5,
    )
    return {row["text"] for row in json.loads(result.stdout)} == {text_a, text_b}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", type=lambda value: str(Path(value).resolve()))
    parser.add_argument("--runs", type=int, default=1)
    args = parser.parse_args()
    if args.runs < 1:
        parser.error("--runs must be positive")
    if os.name != "posix":
        parser.error("the stdin pipe probe requires POSIX")
    with tempfile.TemporaryDirectory(prefix="mclip-concurrent-cli-") as root:
        kept = 0
        for run in range(args.runs):
            folder = Path(root, str(run))
            folder.mkdir()
            kept += check(args.binary, folder / "history.json")
    print(json.dumps({"runs": args.runs, "bothWritesPreserved": kept}))
    return int(kept != args.runs)


if __name__ == "__main__":
    raise SystemExit(main())
