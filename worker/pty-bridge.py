#!/usr/bin/env python3
"""Pont PTY pour le serveur de shell : lance une commande dans un pseudo-terminal et relaie les octets.

  pty-bridge.py COLS ROWS -- commande [arguments...]

- stdin  -> terminal de la commande
- terminal de la commande -> stdout
- fd 3 (optionnel) : lignes « COLS ROWS » qui redimensionnent le terminal
Le code de sortie est celui de la commande. Aucune dépendance native : c'est ce qui évite node-pty sur le serveur.
"""
import fcntl
import os
import pty
import select
import struct
import sys
import termios


def set_size(fd, cols, rows):
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))


def fd_open(fd):
    try:
        os.fstat(fd)
        return True
    except OSError:
        return False


def main():
    if len(sys.argv) < 5 or sys.argv[3] != "--":
        sys.exit("usage: pty-bridge.py COLS ROWS -- command [args...]")
    cols, rows = int(sys.argv[1]), int(sys.argv[2])
    command = sys.argv[4:]

    pid, master = pty.fork()
    if pid == 0:
        os.execvp(command[0], command)
    set_size(master, cols, rows)

    watched = [0, master] + ([3] if fd_open(3) else [])
    control = b""
    while True:
        try:
            ready, _, _ = select.select(watched, [], [])
        except InterruptedError:
            continue
        if master in ready:
            try:
                data = os.read(master, 65536)
            except OSError:
                data = b""  # EIO : la commande est terminée
            if not data:
                break
            os.write(1, data)
        if 0 in ready:
            data = os.read(0, 65536)
            if not data:
                watched.remove(0)  # le client s'est déconnecté : la commande reçoit un EOF
                os.write(master, b"\x04")
            else:
                os.write(master, data)
        if 3 in ready:
            data = os.read(3, 4096)
            if not data:
                watched.remove(3)
            control += data
            while b"\n" in control:
                line, control = control.split(b"\n", 1)
                try:
                    c, r = line.split()
                    set_size(master, max(10, min(int(c), 500)), max(4, min(int(r), 200)))
                except ValueError:
                    pass

    _, status = os.waitpid(pid, 0)
    sys.exit(os.waitstatus_to_exitcode(status))


main()
