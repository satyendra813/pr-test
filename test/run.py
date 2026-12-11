"""
run.py — Development runner with auto-restart capability.

Starts both the FastAPI backend (port 8000) and the Vite frontend
dev server (port 5173) in parallel, and automatically restarts them
if they exit or crash.
"""
import subprocess
import sys
import os
import time

ROOT = os.path.dirname(os.path.abspath(__file__))
BACKEND_DIR = os.path.join(ROOT, "backend")
FRONTEND_DIR = os.path.join(ROOT, "frontend") 


def start_backend():
    print("--> Starting FastAPI backend on http://localhost:8000 ...")
    return subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app.main:app",
         "--host", "0.0.0.0", "--port", "8000", "--reload"],
        cwd=BACKEND_DIR,
        env={**os.environ},
    )


def start_frontend():
    print("--> Starting Vite frontend on http://localhost:5173 ...")
    npm_cmd = "npm.cmd" if sys.platform == "win32" else "npm"
    return subprocess.Popen(
        [npm_cmd, "run", "dev"],
        cwd=FRONTEND_DIR,
        env={**os.environ},
    )


def main():
    backend_proc = None
    frontend_proc = None

    print("\n=== AI Code Review Agent dev servers are starting ===")
    print("Backend:  http://localhost:8000")
    print("Frontend: http://localhost:5173")
    print("API Docs: http://localhost:8000/docs")
    print("\nPress Ctrl+C to stop both servers permanently.\n")

    try:
        backend_proc = start_backend()
        frontend_proc = start_frontend()

        while True:
            # Monitor Backend Process
            if backend_proc.poll() is not None:
                ret = backend_proc.poll()
                print(f"\n⚠️  [Backend] Process exited with code {ret}. Auto-restarting in 3 seconds...")
                time.sleep(3)
                backend_proc = start_backend()

            # Monitor Frontend Process
            if frontend_proc.poll() is not None:
                ret = frontend_proc.poll()
                print(f"\n⚠️  [Frontend] Process exited with code {ret}. Auto-restarting in 3 seconds...")
                time.sleep(3)
                frontend_proc = start_frontend()

            time.sleep(1)

    except KeyboardInterrupt:
        print("\n[Runner] Shutting down both servers gracefully...")
        for name, proc in [("Backend", backend_proc), ("Frontend", frontend_proc)]:
            if proc and proc.poll() is None:
                print(f"   Stopping {name}...")
                proc.terminate()
                try:
                    proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    proc.kill()
        print("[Runner] Done!")


if __name__ == "__main__":
    main()
