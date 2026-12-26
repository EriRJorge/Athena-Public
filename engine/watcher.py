"""Safe local JSON command intake for the A.T.H.E.N.A. reference scaffold.

This watcher validates envelopes and records decisions. It deliberately does
not execute requested actions, call a model, or access network services.
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import re
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

MAX_CONFIG_BYTES = 64 * 1024
MAX_COMMAND_BYTES = 256 * 1024
ID_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$")
ROLE_TIERS = {"ADMIN", "SPOUSAL", "DEVELOPER", "JUNIOR", "GUEST"}
ACTION_ROLES = {
    "task.create": ROLE_TIERS,
    "task.list": ROLE_TIERS,
    "briefing.generate": {"ADMIN", "SPOUSAL", "DEVELOPER"},
}

LOGGER = logging.getLogger("athena.watcher")


class CommandError(ValueError):
    """A command is malformed or violates the local intake policy."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def read_json_file(path: Path, max_bytes: int) -> Any:
    """Read one bounded JSON document without following a symlink."""
    if path.is_symlink() or not path.is_file():
        raise CommandError("invalid_file", "Input must be a regular non-symlink file.")
    if path.stat().st_size > max_bytes:
        raise CommandError("file_too_large", "JSON file exceeds the configured limit.")
    try:
        with path.open("r", encoding="utf-8") as handle:
            return json.load(handle)
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise CommandError("invalid_json", "File is not valid UTF-8 JSON.") from exc


def load_config(path: Path) -> dict[str, Any]:
    config = read_json_file(path, MAX_CONFIG_BYTES)
    if not isinstance(config, dict):
        raise CommandError("invalid_config", "Configuration must be a JSON object.")
    required = {"inbox_dir", "outbox_dir", "archive_dir", "poll_interval_seconds"}
    if not required.issubset(config):
        raise CommandError("invalid_config", "Configuration is missing required fields.")
    interval = config["poll_interval_seconds"]
    if not isinstance(interval, (int, float)) or isinstance(interval, bool) or not 0.2 <= interval <= 300:
        raise CommandError("invalid_config", "poll_interval_seconds must be between 0.2 and 300.")
    base = path.resolve().parent
    paths: dict[str, Path] = {}
    for key in ("inbox_dir", "outbox_dir", "archive_dir"):
        value = config[key]
        if not isinstance(value, str) or not value.strip():
            raise CommandError("invalid_config", f"{key} must be a non-empty path.")
        candidate = Path(value)
        paths[key] = (base / candidate).resolve() if not candidate.is_absolute() else candidate.resolve()
    if len(set(paths.values())) != len(paths):
        raise CommandError("invalid_config", "Inbox, outbox, and archive paths must be distinct.")
    config.update(paths)
    return config


def parse_timestamp(value: Any, field: str) -> datetime:
    if not isinstance(value, str):
        raise CommandError("invalid_timestamp", f"{field} must be an ISO-8601 timestamp.")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise CommandError("invalid_timestamp", f"{field} must be an ISO-8601 timestamp.") from exc
    if parsed.tzinfo is None:
        raise CommandError("invalid_timestamp", f"{field} must include a timezone.")
    return parsed.astimezone(timezone.utc)


def validate_command(command: Any) -> tuple[str, str]:
    if not isinstance(command, dict):
        raise CommandError("invalid_command", "Command must be a JSON object.")
    command_id = command.get("command_id")
    if not isinstance(command_id, str) or not ID_PATTERN.fullmatch(command_id):
        raise CommandError("invalid_command_id", "command_id is missing or invalid.")
    if command.get("schema_version") != "1.0":
        raise CommandError("unsupported_schema", "schema_version must be 1.0.")
    now = datetime.now(timezone.utc)
    issued = parse_timestamp(command.get("issued_at"), "issued_at")
    expires = parse_timestamp(command.get("expires_at"), "expires_at")
    if issued > now or (now - issued).total_seconds() > 300:
        raise CommandError("stale_command", "Command is too far in the future or older than five minutes.")
    if expires <= now or expires <= issued:
        raise CommandError("expired_command", "Command is expired or has an invalid expiry.")
    actor = command.get("actor")
    if not isinstance(actor, dict) or not isinstance(actor.get("id"), str):
        raise CommandError("invalid_actor", "actor.id is required.")
    if not ID_PATTERN.fullmatch(actor["id"]):
        raise CommandError("invalid_actor", "actor.id is invalid.")
    role = actor.get("role")
    if role not in ROLE_TIERS:
        raise CommandError("invalid_role", "actor.role is not a supported role tier.")
    action = command.get("action")
    if action not in ACTION_ROLES:
        raise CommandError("unknown_action", "action is not in the local allowlist.")
    if role not in ACTION_ROLES[action]:
        raise CommandError("forbidden", "Role is not permitted to request this action.")
    if not isinstance(command.get("payload"), dict):
        raise CommandError("invalid_payload", "payload must be a JSON object.")
    approval = command.get("approval", {})
    if not isinstance(approval, dict):
        raise CommandError("invalid_approval", "approval must be a JSON object.")
    if approval.get("required") is True:
        raise CommandError("approval_required", "Command requires explicit approval.")
    return command_id, action


def write_status(outbox: Path, status: dict[str, Any]) -> None:
    outbox.mkdir(parents=True, exist_ok=True)
    target = outbox / f"{status['command_id']}.status.json"
    temporary = outbox / f".{uuid.uuid4().hex}.tmp"
    try:
        with temporary.open("x", encoding="utf-8") as handle:
            json.dump(status, handle, indent=2)
            handle.write("\n")
        os.replace(temporary, target)
    finally:
        temporary.unlink(missing_ok=True)


def process_file(source: Path, config: dict[str, Any]) -> None:
    command_id = source.stem if ID_PATTERN.fullmatch(source.stem) else f"invalid-{uuid.uuid4().hex}"
    state = "rejected"
    code: str | None = None
    try:
        command = read_json_file(source, MAX_COMMAND_BYTES)
        if (
            isinstance(command, dict)
            and isinstance(command.get("command_id"), str)
            and ID_PATTERN.fullmatch(command["command_id"])
        ):
            command_id = command["command_id"]
        command_id, action = validate_command(command)
        state = "accepted"
        LOGGER.info("command_decision command_id=%s action=%s state=%s", command_id, action, state)
    except CommandError as exc:
        code = exc.code
        LOGGER.warning("command_decision source=%s state=rejected code=%s", source.name, code)
    except OSError:
        code = "file_error"
        LOGGER.exception("command_decision source=%s state=rejected code=%s", source.name, code)
    status = {
        "command_id": command_id,
        "correlation_id": str(uuid.uuid4()),
        "state": state,
        "recorded_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }
    if code:
        status["error_code"] = code
    write_status(config["outbox_dir"], status)
    config["archive_dir"].mkdir(parents=True, exist_ok=True)
    destination = config["archive_dir"] / source.name
    if destination.exists():
        destination = config["archive_dir"] / f"{source.stem}.{uuid.uuid4().hex}.json"
    source.replace(destination)


def watch(config: dict[str, Any], once: bool = False) -> None:
    inbox: Path = config["inbox_dir"]
    inbox.mkdir(parents=True, exist_ok=True)
    config["outbox_dir"].mkdir(parents=True, exist_ok=True)
    config["archive_dir"].mkdir(parents=True, exist_ok=True)
    LOGGER.info("watcher_started inbox=%s", inbox)
    while True:
        for source in sorted(inbox.glob("*.json")):
            if source.is_symlink() or not source.is_file():
                LOGGER.warning("skipping non-regular inbox entry name=%s", source.name)
                continue
            try:
                process_file(source, config)
            except OSError:
                LOGGER.exception("failed_to_process source=%s", source.name)
        if once:
            return
        time.sleep(config["poll_interval_seconds"])


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, required=True, help="Path to a private JSON configuration file.")
    parser.add_argument("--once", action="store_true", help="Process the current inbox once and exit.")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    try:
        watch(load_config(args.config), once=args.once)
    except (CommandError, OSError) as exc:
        LOGGER.error("watcher_stopped error=%s", exc)
        return 2
    except KeyboardInterrupt:
        LOGGER.info("watcher_stopped reason=interrupt")
    return 0


if __name__ == "__main__":
    sys.exit(main())
