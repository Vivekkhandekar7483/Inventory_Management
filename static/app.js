const LOW_STOCK_LIMIT = 5;
const money = value => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 2
}).format(value);

const productTable = document.getElementById("productTable");
const searchInput = document.getElementById("searchInput");
const formMessage = document.getElementById("formMessage");

document.getElementById("today").textContent = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit", month: "short", year: "numeric"
}).format(new Date());

async function api(url, options = {}) {
  const response = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

async function loadDashboard() {
  try {
    const [summary, products] = await Promise.all([
      api("/api/summary"),
      api("/api/products")
    ]);
    document.getElementById("productCount").textContent = summary.product_count;
    document.getElementById("totalUnits").textContent = summary.total_units;
    document.getElementById("inventoryValue").textContent = money(summary.inventory_value);
    document.getElementById("lowStockCount").textContent = summary.low_stock_count;

    const low = products.filter(p => p.quantity < LOW_STOCK_LIMIT);
    document.getElementById("lowStockList").innerHTML = low.length
      ? low.map(p => `<div class="low-stock-item"><div>${escapeHtml(p.name)}<small>${money(p.price)} per unit</small></div><span class="qty-warning">${p.quantity} left</span></div>`).join("")
      : '<div class="empty-state">No low-stock products. Stock levels look good.</div>';
  } catch (error) {
    showMessage(error.message, true);
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}

async function loadProducts(search = "") {
  try {
    const products = await api(`/api/products?search=${encodeURIComponent(search)}`);
    if (!products.length) {
      productTable.innerHTML = '<tr><td colspan="5" class="empty-state">No products found. Add a product to get started.</td></tr>';
    } else {
      productTable.innerHTML = products.map(p => {
        const status = p.quantity === 0 ? ["out", "Out of stock"]
          : p.quantity < LOW_STOCK_LIMIT ? ["low", "Low stock"] : ["in", "In stock"];
        return `<tr>
          <td>${escapeHtml(p.name)}</td>
          <td>${money(p.price)}</td>
          <td>${p.quantity}</td>
          <td><span class="status ${status[0]}">${status[1]}</span></td>
          <td><div class="action-group">
            <button class="action-btn" onclick="changeStock(${p.id}, 'increase')">＋ Add</button>
            <button class="action-btn" onclick="changeStock(${p.id}, 'decrease')">− Remove</button>
            <button class="action-btn delete-btn" onclick="deleteProduct(${p.id}, '${escapeHtml(p.name).replace(/'/g, "\\'")}')">Delete</button>
          </div></td>
        </tr>`;
      }).join("");
    }
    document.getElementById("resultCount").textContent = `${products.length} product${products.length === 1 ? "" : "s"}`;
  } catch (error) {
    productTable.innerHTML = `<tr><td colspan="5" class="empty-state">${escapeHtml(error.message)}</td></tr>`;
  }
}

function showMessage(message, isError = false) {
  formMessage.textContent = message;
  formMessage.className = `form-message ${isError ? "error" : "success"}`;
}

document.getElementById("addForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(event.target);
  const payload = {
    name: form.get("name"),
    price: form.get("price"),
    quantity: form.get("quantity")
  };
  try {
    await api("/api/products", { method: "POST", body: JSON.stringify(payload) });
    event.target.reset();
    showMessage("Product added successfully.");
    await refresh();
  } catch (error) {
    showMessage(error.message, true);
  }
});

async function changeStock(id, action) {
  const label = action === "increase" ? "add to" : "remove from";
  const raw = prompt(`How many units do you want to ${label} this product?`);
  if (raw === null) return;
  const quantity = Number(raw);
  if (!Number.isInteger(quantity) || quantity <= 0) {
    alert("Enter a positive whole number.");
    return;
  }
  try {
    await api(`/api/products/${id}/stock`, {
      method: "PATCH", body: JSON.stringify({ action, quantity })
    });
    await refresh();
  } catch (error) {
    alert(error.message);
  }
}

async function deleteProduct(id, name) {
  if (!confirm(`Delete "${name}" from inventory? This cannot be undone.`)) return;
  try {
    await api(`/api/products/${id}`, { method: "DELETE" });
    await refresh();
  } catch (error) {
    alert(error.message);
  }
}

async function refresh() {
  await Promise.all([loadDashboard(), loadProducts(searchInput.value)]);
}

let searchTimer;
searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadProducts(searchInput.value), 200);
});

refresh();
