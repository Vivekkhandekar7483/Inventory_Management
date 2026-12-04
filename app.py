from flask import Flask, render_template, request, jsonify
import sqlite3
from pathlib import Path

app = Flask(__name__)
DB_PATH = Path(__file__).with_name("inventory.db")
LOW_STOCK_LIMIT = 5

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    with get_db() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS products (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL COLLATE NOCASE UNIQUE,
                price REAL NOT NULL CHECK(price > 0),
                quantity INTEGER NOT NULL CHECK(quantity >= 0)
            )
        """)

@app.route("/")
def home():
    return render_template("index.html")

@app.get("/api/products")
def get_products():
    search = request.args.get("search", "").strip()
    with get_db() as conn:
        if search:
            rows = conn.execute(
                "SELECT * FROM products WHERE name LIKE ? ORDER BY name",
                (f"%{search}%",)
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM products ORDER BY name").fetchall()
    return jsonify([dict(row) for row in rows])

@app.post("/api/products")
def add_product():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    try:
        price = float(data.get("price"))
        quantity = int(data.get("quantity"))
    except (TypeError, ValueError):
        return jsonify(error="Price must be a number and quantity must be a whole number."), 400

    if not name:
        return jsonify(error="Product name cannot be empty."), 400
    if price <= 0 or quantity < 0:
        return jsonify(error="Price must be greater than 0 and quantity cannot be negative."), 400

    try:
        with get_db() as conn:
            cursor = conn.execute(
                "INSERT INTO products (name, price, quantity) VALUES (?, ?, ?)",
                (name, price, quantity)
            )
            product = conn.execute(
                "SELECT * FROM products WHERE id = ?", (cursor.lastrowid,)
            ).fetchone()
        return jsonify(dict(product)), 201
    except sqlite3.IntegrityError:
        return jsonify(error="A product with this name already exists."), 409

@app.patch("/api/products/<int:product_id>/stock")
def update_stock(product_id):
    data = request.get_json(silent=True) or {}
    action = data.get("action")
    try:
        amount = int(data.get("quantity"))
    except (TypeError, ValueError):
        return jsonify(error="Enter a valid whole-number quantity."), 400

    if amount <= 0:
        return jsonify(error="Quantity must be greater than zero."), 400
    if action not in ("increase", "decrease"):
        return jsonify(error="Choose increase or decrease."), 400

    with get_db() as conn:
        product = conn.execute(
            "SELECT * FROM products WHERE id = ?", (product_id,)
        ).fetchone()
        if product is None:
            return jsonify(error="Product not found."), 404

        if action == "decrease" and amount > product["quantity"]:
            return jsonify(error="Insufficient stock."), 400

        change = amount if action == "increase" else -amount
        conn.execute(
            "UPDATE products SET quantity = quantity + ? WHERE id = ?",
            (change, product_id)
        )
        updated = conn.execute(
            "SELECT * FROM products WHERE id = ?", (product_id,)
        ).fetchone()
    return jsonify(dict(updated))

@app.delete("/api/products/<int:product_id>")
def delete_product(product_id):
    with get_db() as conn:
        cursor = conn.execute("DELETE FROM products WHERE id = ?", (product_id,))
        if cursor.rowcount == 0:
            return jsonify(error="Product not found."), 404
    return jsonify(message="Product deleted.")

@app.get("/api/summary")
def summary():
    with get_db() as conn:
        row = conn.execute("""
            SELECT COUNT(*) AS product_count,
                   COALESCE(SUM(price * quantity), 0) AS inventory_value,
                   COALESCE(SUM(quantity), 0) AS total_units,
                   COALESCE(SUM(CASE WHEN quantity < ? THEN 1 ELSE 0 END), 0) AS low_stock_count
            FROM products
        """, (LOW_STOCK_LIMIT,)).fetchone()
    return jsonify(dict(row))

if __name__ == "__main__":
    init_db()
    app.run(debug=True)
