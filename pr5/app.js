const PROFILE_STORAGE_KEYS = {
  theme: "alyaStore:theme",
  recentProducts: "alyaStore:recentProducts",
  firstVisit: "alyaStore:firstVisit",
};

export class UserProfile {
  constructor(storage = localStorage) {
    this.storage = storage;
    const storedTheme = storage.getItem(PROFILE_STORAGE_KEYS.theme);
    this.theme = storedTheme === "dark" ? "dark" : "light";
    if (storedTheme !== this.theme) {
      storage.setItem(PROFILE_STORAGE_KEYS.theme, this.theme);
    }

    const storedFirstVisit = storage.getItem(PROFILE_STORAGE_KEYS.firstVisit);
    this.firstVisit = storedFirstVisit || new Date().toISOString();
    if (!storedFirstVisit) {
      storage.setItem(PROFILE_STORAGE_KEYS.firstVisit, this.firstVisit);
    }

    const storedProducts = JSON.parse(storage.getItem(PROFILE_STORAGE_KEYS.recentProducts) || "[]");
    this.recentProducts = Array.isArray(storedProducts)
      ? storedProducts.filter((productId) => typeof productId === "string").slice(0, 3)
      : [];
  }

  saveTheme(theme) {
    this.theme = theme;
    this.storage.setItem(PROFILE_STORAGE_KEYS.theme, theme);
  }

  recordProductView(productId) {
    this.recentProducts = [
      productId,
      ...this.recentProducts.filter((recentId) => recentId !== productId),
    ].slice(0, 3);
    this.storage.setItem(PROFILE_STORAGE_KEYS.recentProducts, JSON.stringify(this.recentProducts));
  }
}

export class StorePage {
  constructor() {
    this.page = document.documentElement;
    this.profile = new UserProfile();
    this.themeToggle = document.querySelector("#theme-toggle");
    this.productDialog = document.querySelector("#product-dialog");
    this.cartDialog = document.querySelector("#cart-dialog");
    this.cartToggle = document.querySelector("#cart-toggle");
    this.cartCount = document.querySelector("#cart-count");
    this.cartItems = document.querySelector("#cart-items");
    this.cartEmpty = document.querySelector("#cart-empty");
    this.cartTotal = document.querySelector("#cart-total");
    this.clearCartButton = document.querySelector("#clear-cart");
    this.cart = new Map();
  }

  init() {
    this.applyTheme(this.profile.theme);
    this.renderProfile();
    this.themeToggle.addEventListener("click", () => this.toggleTheme());

    document.querySelectorAll(".view-product").forEach((button) => {
      button.addEventListener("click", () => this.showProduct(button));
    });

    document.querySelectorAll(".add-to-cart").forEach((button) => {
      button.addEventListener("click", () => this.addToCart(button));
    });

    document.querySelector("#close-dialog").addEventListener("click", () => {
      this.productDialog.close();
    });

    this.cartToggle.addEventListener("click", () => this.cartDialog.showModal());
    document.querySelector("#close-cart").addEventListener("click", () => {
      this.cartDialog.close();
    });
    this.clearCartButton.addEventListener("click", () => {
      this.cart.clear();
      this.renderCart();
    });

    this.renderCart();
  }

  toggleTheme() {
    const theme = this.page.dataset.theme === "dark" ? "light" : "dark";
    this.profile.saveTheme(theme);
    this.applyTheme(theme);
  }

  applyTheme(theme) {
    const isDark = theme === "dark";
    this.page.dataset.theme = theme;
    this.themeToggle.setAttribute("aria-pressed", String(isDark));
    this.themeToggle.textContent = isDark
      ? "Включить светлую тему"
      : "Включить тёмную тему";
    document.querySelector("#profile-theme").textContent = isDark ? "Тёмная" : "Светлая";
  }

  renderProfile() {
    const firstVisit = document.querySelector("#profile-first-visit");
    firstVisit.dateTime = this.profile.firstVisit;
    firstVisit.textContent = new Date(this.profile.firstVisit).toLocaleString("ru-RU");

    const productNames = new Map(
      Array.from(document.querySelectorAll(".view-product"), (button) => [
        button.dataset.productId,
        button.dataset.name,
      ]),
    );
    const recentProducts = document.querySelector("#recent-products");
    recentProducts.replaceChildren();

    if (this.profile.recentProducts.length === 0) {
      const emptyMessage = document.createElement("li");
      emptyMessage.textContent = "Пока нет просмотренных товаров.";
      recentProducts.append(emptyMessage);
      return;
    }

    this.profile.recentProducts.forEach((productId) => {
      const item = document.createElement("li");
      item.textContent = productNames.get(productId) || productId;
      recentProducts.append(item);
    });
  }

  showProduct(button) {
    this.profile.recordProductView(button.dataset.productId);
    this.renderProfile();
    document.querySelector("#dialog-title").textContent = button.dataset.name;
    document.querySelector("#dialog-description").textContent = button.dataset.description;
    document.querySelector("#dialog-price").textContent = button.dataset.price;
    this.productDialog.showModal();
  }

  addToCart(button) {
    const name = button.dataset.name;
    const price = Number(button.dataset.price);
    const product = this.cart.get(name);

    if (product) {
      product.quantity += 1;
    } else {
      this.cart.set(name, { name, price, quantity: 1 });
    }

    this.renderCart();
  }

  renderCart() {
    this.cartItems.replaceChildren();

    let itemCount = 0;
    let total = 0;

    this.cart.forEach((product) => {
      itemCount += product.quantity;
      total += product.price * product.quantity;

      const item = document.createElement("li");
      item.className = "cart-item";

      const description = document.createElement("span");
      description.textContent = `${product.name} — ${this.formatPrice(product.price * product.quantity)}`;

      const actions = document.createElement("div");
      actions.className = "cart-item-actions";

      const decreaseButton = document.createElement("button");
      decreaseButton.type = "button";
      decreaseButton.textContent = "−";
      decreaseButton.setAttribute("aria-label", `Уменьшить количество товара «${product.name}»`);
      decreaseButton.addEventListener("click", () => this.changeQuantity(product.name, -1));

      const quantity = document.createElement("span");
      quantity.textContent = String(product.quantity);
      quantity.setAttribute("aria-label", `Количество: ${product.quantity}`);

      const increaseButton = document.createElement("button");
      increaseButton.type = "button";
      increaseButton.textContent = "+";
      increaseButton.setAttribute("aria-label", `Увеличить количество товара «${product.name}»`);
      increaseButton.addEventListener("click", () => this.changeQuantity(product.name, 1));

      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.textContent = "Удалить";
      removeButton.setAttribute("aria-label", `Удалить ${product.name} из корзины`);
      removeButton.addEventListener("click", () => {
        this.cart.delete(product.name);
        this.renderCart();
      });

      actions.append(decreaseButton, quantity, increaseButton, removeButton);
      item.append(description, actions);
      this.cartItems.append(item);
    });

    this.cartCount.textContent = String(itemCount);
    this.cartTotal.textContent = this.formatPrice(total);
    this.cartEmpty.hidden = this.cart.size > 0;
    this.clearCartButton.disabled = this.cart.size === 0;
  }

  changeQuantity(name, change) {
    const product = this.cart.get(name);

    if (!product) {
      return;
    }

    product.quantity += change;
    if (product.quantity <= 0) {
      this.cart.delete(name);
    }

    this.renderCart();
  }

  formatPrice(price) {
    return `${new Intl.NumberFormat("ru-RU").format(price)} ₽`;
  }
}

export class SessionMetrics {
  constructor() {
    this.storageKeys = {
      clicks: "alyaStore:sessionClicks",
      pageViews: "alyaStore:sessionPageViews",
      startedAt: "alyaStore:sessionStartedAt",
    };
    this.clicks = Number(sessionStorage.getItem(this.storageKeys.clicks)) || 0;
    this.pageViews = Number(sessionStorage.getItem(this.storageKeys.pageViews)) || 0;
    this.startedAt = sessionStorage.getItem(this.storageKeys.startedAt);
  }

  init() {
    if (!this.startedAt) {
      this.startedAt = String(Date.now());
      sessionStorage.setItem(this.storageKeys.startedAt, this.startedAt);
    }

    this.pageViews += 1;
    sessionStorage.setItem(this.storageKeys.pageViews, String(this.pageViews));

    document.addEventListener("click", () => {
      this.clicks += 1;
      sessionStorage.setItem(this.storageKeys.clicks, String(this.clicks));
      this.render();
    }, true);

    this.render();
  }

  render() {
    document.querySelector("#session-click-count").textContent = String(this.clicks);
    document.querySelector("#session-page-views").textContent = String(this.pageViews);
    document.querySelector("#session-started-at").dateTime = new Date(Number(this.startedAt)).toISOString();
    document.querySelector("#session-started-at").textContent = new Date(Number(this.startedAt)).toLocaleString("ru-RU");
  }
}

export function initializeStorePage() {
  new StorePage().init();
  new SessionMetrics().init();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeStorePage, { once: true });
} else {
  initializeStorePage();
}
