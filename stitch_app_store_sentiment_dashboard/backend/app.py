import os
from pathlib import Path
from flask import Flask, send_from_directory
from backend.routes import api

BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BASE_DIR.parent / "everything"

app = Flask(
    __name__,
    static_folder=str(BASE_DIR / "static"),
    static_url_path="/static"
)
app.register_blueprint(api)

@app.route("/", methods=["GET"])
def index():
    return send_from_directory(str(FRONTEND_DIR), "merged_app.html")

@app.route("/<path:path>", methods=["GET"])
def catch_all(path):
    if path.startswith("api/"):
        return ("", 404)
    if path.startswith("static/"):
        return app.send_static_file(path.replace("static/", ""))
    return send_from_directory(str(FRONTEND_DIR), "merged_app.html")

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    app.run(host="0.0.0.0", port=port, debug=True)
