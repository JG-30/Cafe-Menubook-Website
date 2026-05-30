const tableCountDefault = 12;

const menuItems = [
  {
    id: "masala-tea",
    name: "Masala Tea",
    category: "Drinks",
    price: 35,
    description: "Fresh milk tea with ginger, cardamom, and warming spices.",
    image: "url('assets/masala-tea.svg')"
  },
  {
    id: "cold-coffee",
    name: "Cold Coffee",
    category: "Drinks",
    price: 95,
    description: "Chilled coffee blended with milk and a smooth creamy finish.",
    image: "url('assets/cold-coffee.svg')"
  },
  {
    id: "veg-sandwich",
    name: "Veg Sandwich",
    category: "Snacks",
    price: 110,
    description: "Grilled bread layered with vegetables, chutney, and cheese.",
    image: "url('assets/veg-sandwich.svg')"
  },
  {
    id: "paneer-wrap",
    name: "Paneer Wrap",
    category: "Snacks",
    price: 145,
    description: "Soft wrap filled with spicy paneer, onions, peppers, and sauce.",
    image: "url('assets/paneer-wrap.svg')"
  },
  {
    id: "white-sauce-pasta",
    name: "White Sauce Pasta",
    category: "Meals",
    price: 190,
    description: "Creamy pasta tossed with herbs, vegetables, and parmesan.",
    image: "url('assets/white-sauce-pasta.svg')"
  },
  {
    id: "margherita-pizza",
    name: "Margherita Pizza",
    category: "Meals",
    price: 230,
    description: "Crisp base with tomato sauce, mozzarella, and basil.",
    image: "url('assets/margherita-pizza.svg')"
  },
  {
    id: "brownie",
    name: "Chocolate Brownie",
    category: "Desserts",
    price: 120,
    description: "Warm chocolate brownie served with a soft fudgy center.",
    image: "url('assets/brownie.svg')"
  },
  {
    id: "cheesecake",
    name: "Classic Cheesecake",
    category: "Desserts",
    price: 150,
    description: "Light cheesecake with a biscuit base and berry topping.",
    image: "url('assets/cheesecake.svg')"
  }
];

const state = {
  activeCategory: "All",
  cart: {},
  orders: []
};

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0
});

const qs = new URLSearchParams(window.location.search);
const tableFromQr = Number(qs.get("table"));
const isCustomerMode = Number.isFinite(tableFromQr) && tableFromQr > 0;
const initialTable = isCustomerMode ? tableFromQr : 1;

const tableSelect = document.querySelector("#table-select");
const menuGrid = document.querySelector("#menu-grid");
const categoryTabs = document.querySelector("#category-tabs");
const cartList = document.querySelector("#cart-list");
const cartTotal = document.querySelector("#cart-total");
const orderStatus = document.querySelector("#order-status");
const customerName = document.querySelector("#customer-name");
const orderNote = document.querySelector("#order-note");
const ordersGrid = document.querySelector("#orders-grid");
const tableCount = document.querySelector("#table-count");
const qrBaseUrl = document.querySelector("#qr-base-url");
const qrGrid = document.querySelector("#qr-grid");

function saveOrders() {
  localStorage.setItem("cafe-orders", JSON.stringify(state.orders));
}

async function apiRequest(path, options = {}) {
  if (window.location.protocol === "file:") {
    throw new Error("API unavailable when opened as a file.");
  }

  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || "Request failed.");
  }

  return response.json();
}

async function loadOrders() {
  try {
    state.orders = await apiRequest("/api/orders");
  } catch (error) {
    state.orders = JSON.parse(localStorage.getItem("cafe-orders") || "[]");
  }
  renderOrders();
}

function itemById(id) {
  return menuItems.find((item) => item.id === id);
}

function getCartLines() {
  return Object.entries(state.cart)
    .map(([id, quantity]) => ({ ...itemById(id), quantity }))
    .filter((item) => item.quantity > 0);
}

function getCartTotal() {
  return getCartLines().reduce((sum, item) => sum + item.price * item.quantity, 0);
}

function setQuantity(id, quantity) {
  if (quantity <= 0) {
    delete state.cart[id];
  } else {
    state.cart[id] = quantity;
  }
  renderCart();
  renderMenu();
}

function renderTables() {
  const totalTables = Number(tableCount?.value) || tableCountDefault;
  tableSelect.innerHTML = Array.from({ length: totalTables }, (_, index) => {
    const table = index + 1;
    return `<option value="${table}">Table ${table}</option>`;
  }).join("");
  tableSelect.value = Math.min(initialTable, totalTables);
  tableSelect.disabled = isCustomerMode;
}

function renderCategories() {
  const categories = ["All", ...new Set(menuItems.map((item) => item.category))];
  categoryTabs.innerHTML = categories
    .map((category) => `<button class="${category === state.activeCategory ? "active" : ""}" data-category="${category}">${category}</button>`)
    .join("");
}

function renderMenu() {
  const visibleItems = state.activeCategory === "All"
    ? menuItems
    : menuItems.filter((item) => item.category === state.activeCategory);

  menuGrid.innerHTML = visibleItems.map((item) => {
    const quantity = state.cart[item.id] || 0;
    return `
      <article class="menu-card">
        <div class="menu-image" style="background-image: ${item.image}"></div>
        <div class="menu-card-body">
          <div>
            <h3>${item.name}</h3>
            <p>${item.description}</p>
          </div>
          <div class="price-line">
            <span>${rupees.format(item.price)}</span>
            <div class="qty-controls" aria-label="${item.name} quantity">
              <button class="icon-btn" data-qty="${item.id}" data-change="-1" title="Remove one">-</button>
              <strong>${quantity}</strong>
              <button class="icon-btn" data-qty="${item.id}" data-change="1" title="Add one">+</button>
            </div>
          </div>
        </div>
      </article>
    `;
  }).join("");
}

function renderCart() {
  const lines = getCartLines();
  if (!lines.length) {
    cartList.innerHTML = `<div class="cart-empty">Your selected items will appear here.</div>`;
  } else {
    cartList.innerHTML = lines.map((item) => `
      <div class="cart-row">
        <div>
          <strong>${item.name}</strong>
          <p>${item.quantity} x ${rupees.format(item.price)}</p>
        </div>
        <div class="qty-controls">
          <button class="icon-btn" data-qty="${item.id}" data-change="-1" title="Remove one">-</button>
          <strong>${item.quantity}</strong>
          <button class="icon-btn" data-qty="${item.id}" data-change="1" title="Add one">+</button>
        </div>
      </div>
    `).join("");
  }
  cartTotal.textContent = rupees.format(getCartTotal());
}

async function placeOrder() {
  const lines = getCartLines();
  if (!lines.length) {
    orderStatus.textContent = "Please add at least one item.";
    return;
  }

  const orderPayload = {
    table: tableSelect.value,
    customer: customerName.value.trim(),
    note: orderNote.value.trim(),
    items: lines.map(({ id, name, price, quantity }) => ({ id, name, price, quantity })),
    total: getCartTotal()
  };

  let order = null;
  try {
    orderStatus.textContent = "Sending order...";
    order = await apiRequest("/api/orders", {
      method: "POST",
      body: JSON.stringify(orderPayload)
    });
    await loadOrders();
  } catch (error) {
    order = {
      id: crypto.randomUUID(),
      ...orderPayload,
      createdAt: new Date().toISOString(),
      status: "New"
    };
    state.orders.unshift(order);
    saveOrders();
  }

  state.cart = {};
  customerName.value = "";
  orderNote.value = "";
  renderCart();
  renderMenu();
  renderOrders();
  orderStatus.textContent = `Order sent for Table ${order.table}.`;
}

function renderOrders() {
  const openOrders = state.orders.filter((order) => order.status !== "Completed");
  if (!openOrders.length) {
    ordersGrid.innerHTML = `<div class="cart-empty">No active orders yet.</div>`;
    return;
  }

  ordersGrid.innerHTML = openOrders.map((order) => {
    const time = new Date(order.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const nameLine = order.customer ? `<p>${order.customer}</p>` : "";
    const noteLine = order.note ? `<p><strong>Note:</strong> ${order.note}</p>` : "";
    return `
      <article class="order-card">
        <header>
          <div>
            <p class="eyebrow">${time}</p>
            <h3>Table ${order.table}</h3>
            ${nameLine}
          </div>
          <span class="badge">${order.status}</span>
        </header>
        <ol class="order-items">
          ${order.items.map((item) => `<li>${item.quantity} x ${item.name}</li>`).join("")}
        </ol>
        ${noteLine}
        <div class="price-line">
          <strong>${rupees.format(order.total)}</strong>
          <button class="small-action" data-complete="${order.id}">Done</button>
        </div>
      </article>
    `;
  }).join("");
}

function getTableUrl(table) {
  const base = (qrBaseUrl?.value || window.location.origin).replace(/\/$/, "");
  const cleanPath = `${base}${window.location.pathname}`;
  return `${cleanPath}?table=${table}#menu`;
}

function renderQrCodes() {
  const totalTables = Math.max(1, Math.min(50, Number(tableCount.value) || tableCountDefault));
  tableCount.value = totalTables;
  qrGrid.innerHTML = Array.from({ length: totalTables }, (_, index) => {
    const table = index + 1;
    const tableUrl = getTableUrl(table);
    return `
      <article class="qr-card">
        <h3>Table ${table}</h3>
        <div class="qr-box" id="qr-table-${table}">QR loading</div>
        <p class="qr-target">${tableUrl}</p>
      </article>
    `;
  }).join("");

  Array.from({ length: totalTables }, (_, index) => index + 1).forEach((table) => {
    const target = document.querySelector(`#qr-table-${table}`);
    const tableUrl = getTableUrl(table);
    const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=18&data=${encodeURIComponent(tableUrl)}`;
    target.innerHTML = `<img src="${qrSrc}" alt="QR code for Table ${table}" width="220" height="220">`;
  });
}

function showView(view) {
  if (isCustomerMode) view = "menu";
  document.querySelectorAll("[data-view]").forEach((section) => {
    section.classList.toggle("hidden", section.dataset.view !== view);
  });
  document.querySelectorAll("[data-view-link]").forEach((link) => {
    link.classList.toggle("active", link.dataset.viewLink === view);
  });
  if (view === "orders") renderOrders();
  if (view === "qr") renderQrCodes();
}

document.addEventListener("click", async (event) => {
  const quantityButton = event.target.closest("[data-qty]");
  if (quantityButton) {
    const id = quantityButton.dataset.qty;
    const change = Number(quantityButton.dataset.change);
    setQuantity(id, (state.cart[id] || 0) + change);
    return;
  }

  const categoryButton = event.target.closest("[data-category]");
  if (categoryButton) {
    state.activeCategory = categoryButton.dataset.category;
    renderCategories();
    renderMenu();
    return;
  }

  const completeButton = event.target.closest("[data-complete]");
  if (completeButton) {
    const orderId = completeButton.dataset.complete;
    const order = state.orders.find((item) => item.id === orderId);
    if (order) order.status = "Completed";
    try {
      await apiRequest(`/api/orders/${orderId}/complete`, { method: "POST" });
      await loadOrders();
    } catch (error) {
      saveOrders();
    }
    renderOrders();
  }
});

document.querySelector("#place-order").addEventListener("click", placeOrder);
document.querySelector("#clear-orders").addEventListener("click", () => {
  apiRequest("/api/orders/completed", { method: "DELETE" })
    .then((orders) => {
      state.orders = orders;
      renderOrders();
    })
    .catch(() => {
      state.orders = state.orders.filter((order) => order.status !== "Completed");
      saveOrders();
      renderOrders();
    });
});

tableCount.addEventListener("change", () => {
  renderTables();
  renderQrCodes();
});

qrBaseUrl.addEventListener("change", renderQrCodes);

window.addEventListener("hashchange", () => {
  if (isCustomerMode && location.hash !== "#menu") {
    history.replaceState(null, "", `${location.pathname}${location.search}#menu`);
  }
  showView(location.hash.replace("#", "") || "menu");
});

if (isCustomerMode) {
  document.body.classList.add("customer-mode");
  history.replaceState(null, "", `${location.pathname}${location.search}#menu`);
}

renderTables();
renderCategories();
renderMenu();
renderCart();
loadOrders();
showView(location.hash.replace("#", "") || "menu");

apiRequest("/api/server-info")
  .then((info) => {
    if (qrBaseUrl && info.recommendedUrl) {
      qrBaseUrl.value = info.recommendedUrl;
      if ((location.hash.replace("#", "") || "menu") === "qr") renderQrCodes();
    }
  })
  .catch(() => {
    if (qrBaseUrl) qrBaseUrl.value = window.location.origin;
  });

setInterval(() => {
  if ((location.hash.replace("#", "") || "menu") === "orders") loadOrders();
}, 5000);
