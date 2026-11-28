import { useEffect, useRef, useState } from "react";
import {
  Link,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useLocation,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Eye,
  EyeOff,
  Leaf,
  LogOut,
  Menu,
  Moon,
  Search,
  RefreshCw,
  ShoppingBag,
  Sprout,
  Sun,
  Truck,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "./context/AuthContext.jsx";
import { useTheme } from "./context/ThemeContext.jsx";
import api from "./services/api.js";

const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;
const fallbackImage =
  "https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=800&q=85";
const catalogImages = {
  "a2-cow-ghee": "/images/products/a2-cow-ghee.jpg",
  "cold-pressed-coconut-oil": "/images/products/cold-pressed-coconut-oil.jpg",
  "cold-pressed-groundnut-oil": "/images/products/cold-pressed-groundnut-oil.jpg",
  "farm-fresh-green-moong": "/images/products/farm-fresh-green-moong.jpg",
  "organic-jaggery": "/images/products/organic-jaggery.jpg",
  "organic-turmeric-powder": "/images/products/organic-turmeric-powder.jpg",
  "ragi-flour": "/images/products/ragi-flour.jpg",
  "raw-cashews": "/images/products/raw-cashews.jpg",
  "raw-forest-honey": "/images/products/raw-forest-honey.jpg",
  "red-rice": "/images/products/red-rice.jpg",
};
function productImage(product) {
  const savedImage = product?.images?.[0];
  if (savedImage && savedImage !== fallbackImage) return savedImage;
  return catalogImages[product?.slug] || savedImage || fallbackImage;
}
function Protected({ children, roles: allowed }) {
  const { user, ready } = useAuth();
  if (!ready) return <div className="center-screen">Loading your space…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (allowed && !allowed.includes(user.role))
    return <Navigate to="/" replace />;
  return children;
}
function StorefrontRoute({ children }) {
  const { user, ready } = useAuth();
  if (!ready) return <div className="center-screen">Loading your space…</div>;
  if (user?.role === "admin" || user?.role === "sales")
    return <Navigate to="/workspace" replace />;
  return children;
}
function Header({ count }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [menu, setMenu] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef(null);
  const staffUser = user?.role === "admin" || user?.role === "sales";
  const homePath = staffUser ? "/workspace" : "/";
  const navigate = useNavigate();
  useEffect(() => {
    if (!accountOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!accountRef.current?.contains(event.target)) setAccountOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setAccountOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [accountOpen]);
  const signOut = async () => {
    setAccountOpen(false);
    try {
      await logout();
      toast.success("Signed out");
      navigate("/");
    } catch {
      toast.error("Could not sign out. Please try again.");
    }
  };
  return (
    <header className="site-header">
      <div className="header-inner">
        <button
          className="icon-btn mobile-menu"
          onClick={() => setMenu(!menu)}
          aria-label="Toggle navigation"
        >
          {menu ? <X /> : <Menu />}
        </button>
        <Link to={homePath} className="brand">
          <span className="brand-mark">
            <Sprout size={22} />
          </span>
          <span>
            virar<span className="brand-light">organics</span>
            <small>good food, good roots</small>
          </span>
        </Link>
        <nav className={menu ? "nav-links open" : "nav-links"}>
          {staffUser ? (
            <Link to="/workspace" onClick={() => setMenu(false)}>Workspace</Link>
          ) : (
            <>
              <Link to="/shop" onClick={() => setMenu(false)}>Shop all</Link>
              <Link to="/story" onClick={() => setMenu(false)}>Our story</Link>
              <Link to="/bulk" onClick={() => setMenu(false)}>Bulk orders</Link>
              {user?.role === "customer" && <Link to="/orders" onClick={() => setMenu(false)}>My orders</Link>}
            </>
          )}
        </nav>
        <div className="header-actions">
          {!staffUser && <Link to="/shop" className="search-button">
            <Search size={17} />
            <span>Search</span>
          </Link>}
          <button
            className="theme-toggle"
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            aria-pressed={theme === "dark"}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          >
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          {user ? (
            <div className="account-menu" ref={accountRef}>
              <button
                className="account-trigger"
                type="button"
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                onClick={() => setAccountOpen(open => !open)}
              >
                <span className="account-avatar">{user.name?.charAt(0)?.toUpperCase() || "U"}</span>
                <span className="account-trigger-name">{user.name?.split(" ")[0] || "Account"}</span>
                <ChevronDown size={15} />
              </button>
              {accountOpen && (
                <div className="account-dropdown" role="menu">
                  <div className="account-details">
                    <b>{user.name}</b>
                    <span>{user.email}</span>
                    <small>{user.role === "admin" ? "Administrator" : user.role === "sales" ? "Sales executive" : "Customer account"}</small>
                  </div>
                  <button className="account-signout" type="button" role="menuitem" onClick={signOut}>
                    <LogOut size={15} /> Sign out
                  </button>
                </div>
              )}
            </div>
          ) : !user ? (
            <Link className="text-button" to="/login">
              Sign in
            </Link>
          ) : null}
          {!staffUser && <Link to="/cart" className="bag-button" aria-label="Shopping bag">
            <ShoppingBag size={19} />
            <span>{count}</span>
          </Link>}
        </div>
      </div>
    </header>
  );
}
function Shell({ children, count }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const staffUser = user?.role === "admin" || user?.role === "sales";
  const showSignInPrompt = !user && (
    pathname === "/" ||
    pathname === "/shop" ||
    pathname === "/cart" ||
    pathname.startsWith("/product/")
  );
  return (
    <>
      <Header count={count} />
      {showSignInPrompt && (
        <div className="cart-signin-prompt" role="status">
          <span className="cart-signin-icon" aria-hidden="true"><ShoppingBag size={18} /></span>
          <div className="cart-signin-copy">
            <b>Shopping with us?</b>
            <span>Sign in or create an account to add products to your bag and check out.</span>
          </div>
          <Link to="/login">Sign in <ArrowRight size={15} /></Link>
        </div>
      )}
      {children}
      {!staffUser && <footer className="footer">
        <div>
          <Link to="/" className="brand footer-brand">
            <span className="brand-mark">
              <Sprout size={22} />
            </span>
            <span>
              virar<span className="brand-light">organics</span>
              <small>good food, good roots</small>
            </span>
          </Link>
          <p>
            Good food, grown with care.
            <br />
            From our farms to your family.
          </p>
        </div>
        <div>
          <b>Explore</b>
          <Link to="/shop">Shop all</Link>
          <Link to="/story">Our story</Link>
          <Link to="/bulk">Bulk orders</Link>
          <Link to="/orders">My orders</Link>
        </div>
        <div>
          <b>Say hello</b>
          <a href="mailto:hello@virarorganics.com">hello@virarorganics.com</a>
          <span>Virar, Maharashtra, India</span>
        </div>
        <div className="copyright">© 2026 Virar Organics</div>
      </footer>}
    </>
  );
}
function ProductCard({ product, add, decrement, cartReady, cart }) {
  const quantity = cart.find((item) => item._id === product._id)?.quantity || 0;
  return (
    <article className="product-card">
      <Link className="product-image" to={`/product/${product._id}`}>
        <img src={productImage(product)} alt={product.name} />
        <span className="image-tag">
          {product.stock > 0 ? "Farm fresh" : "Sold out"}
        </span>
      </Link>
      <div className="product-meta">
        <span>{product.category}</span>
        <span>
          {product.stock > 0 ? `${product.stock} in stock` : "Out of stock"}
        </span>
      </div>
      <Link to={`/product/${product._id}`} className="product-name">
        {product.name}
      </Link>
      <div className="product-bottom">
        <b>{money(product.price)}</b>
        {quantity > 0 ? (
          <div className="product-quantity" aria-label={`${product.name} quantity`}>
            <button
              onClick={() => decrement(product)}
              aria-label={`Remove one ${product.name} from bag`}
            >
              −
            </button>
            <span aria-live="polite">{quantity}</span>
            <button
              disabled={!cartReady || quantity >= product.stock}
              onClick={() => add(product, 1, false)}
              aria-label={`Add one ${product.name} to bag`}
            >
              +
            </button>
          </div>
        ) : (
          <button
            disabled={!cartReady || !product.stock}
            onClick={() => add(product, 1, true)}
            aria-label={`Add ${product.name} to bag`}
          >
            +
          </button>
        )}
      </div>
    </article>
  );
}
function Home({ add, decrement, cart, cartReady }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    api
      .get("/products?limit=4")
      .then(({ data }) => setProducts(data.products))
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, []);
  return (
    <>
      <div className="hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <Leaf size={14} /> FROM THE SOIL, WITH LOVE
          </div>
          <h1>
            A little closer
            <br />
            to <em>the good</em> stuff.
          </h1>
          <p>
            Thoughtfully grown, honestly sourced, and brought to your table just
            the way nature intended.
          </p>
          <Link className="button button-dark" to="/shop">
            Explore the harvest <ArrowRight size={16} />
          </Link>
          <div className="hero-note">
            <div className="avatar-stack">
              <i>🌱</i>
              <i>🍊</i>
              <i>🌾</i>
            </div>
            <span>Loved by 2,400+ happy homes</span>
          </div>
        </div>
        <div className="hero-image">
          <img
            src="https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=1200&q=90"
            alt="Freshly harvested organic vegetables"
          />
          <div className="image-caption">
            <span>01 / 03</span>
            <b>Nature, in its own time.</b>
          </div>
          <div className="round-stamp">
            GOOD
            <br />
            GROWS
            <br />
            HERE <Leaf size={17} />
          </div>
        </div>
      </div>
      <div className="trust-strip">
        <div>
          <Sprout />
          <span>
            <b>Grown with care</b>
            <small>Small farms, good soil</small>
          </span>
        </div>
        <div>
          <Leaf />
          <span>
            <b>Nothing hidden</b>
            <small>Honest, clean ingredients</small>
          </span>
        </div>
        <div>
          <Truck />
          <span>
            <b>Fresh to your door</b>
            <small>Packed with love</small>
          </span>
        </div>
      </div>
      <div className="section product-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">STRAIGHT FROM THE FARM</span>
            <h2>The good stuff.</h2>
            <p>Everyday essentials, made a little more special.</p>
          </div>
          <Link to="/shop" className="under-link">
            Shop everything <ArrowUpRight size={16} />
          </Link>
        </div>
        {loading ? <div className="empty-inline">Picking today’s fresh finds…</div> : loadError ? <div className="empty-inline">We couldn’t load the pantry. Please try again shortly.</div> : products.length ? <div className="product-grid">{products.map((product) => <ProductCard key={product._id} product={product} add={add} decrement={decrement} cart={cart} cartReady={cartReady} />)}</div> : <div className="empty-inline">Our first harvest is on its way. Check back soon.</div>}
      </div>
      <div className="banner">
        <div>
          <span className="eyebrow">GOOD THINGS COME IN BIGGER BAGS</span>
          <h2>
            Stock up on
            <br />
            <em>the good stuff.</em>
          </h2>
          <p>
            Ordering for your café, store or family? Let's make something good
            happen.
          </p>
          <Link className="button button-light" to="/bulk">
            Ask about bulk orders <ArrowRight size={16} />
          </Link>
        </div>
        <div className="banner-orb">
          🌾
          <span>
            GROWN
            <br />
            WITH
            <br />
            CARE
          </span>
        </div>
      </div>
    </>
  );
}
function StoryPage() {
  return (
    <main className="story-page page-wrap">
      <div className="story-intro story-reveal">
        <div className="story-intro-copy">
          <span className="eyebrow"><Leaf size={14} /> OUR ROOTS</span>
          <h1>Good food begins with good roots.</h1>
          <p>At Virar Organics, we believe everyday food deserves a little more thought. The ingredients we bring home shape our meals, our routines, and the way we care for ourselves.</p>
          <p>That is why we focus on pantry staples chosen for their quality, honest ingredients, and the simple pleasure of good food shared around the table.</p>
          <Link className="button button-dark" to="/shop">Explore the pantry <ArrowRight size={16} /></Link>
        </div>
        <div className="story-art" role="img" aria-label="Virar Organics values: good food, thoughtful choices, and strong roots">
          <div className="story-art-ring" />
          <div className="story-art-mark"><Sprout size={46} /></div>
          <span className="story-art-caption">GOOD FOOD<br />GOOD ROOTS</span>
          <span className="story-art-location">VIRAR · MAHARASHTRA</span>
        </div>
      </div>
      <div className="trust-strip story-values">
        <div><Sprout /><span><b>Thoughtful choices</b><small>Everyday staples, selected with care</small></span></div>
        <div><Leaf /><span><b>Goodness made simple</b><small>Clear ingredients for your pantry</small></span></div>
        <div><Truck /><span><b>Made for sharing</b><small>Good food belongs at every table</small></span></div>
      </div>
      <div className="story-quote story-reveal">
        <span className="eyebrow">A LITTLE GOODNESS, EVERY DAY</span>
        <p>“The good stuff is closer than you think.”</p>
        <Link to="/bulk" className="under-link">Planning a bigger table? <ArrowRight size={15} /></Link>
      </div>
    </main>
  );
}
function Shop({ add, decrement, cart, cartReady }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const [categories, setCategories] = useState([]);
  const query = searchParams.get("search") || "";
  const category = searchParams.get("category") || "";
  useEffect(() => {
    api
      .get("/categories")
      .then(({ data }) => setCategories(data))
      .catch(() => {});
  }, []);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      setLoadError(false);
      try { const { data } = await api.get("/products", { params: { search: query, category } }); if (active) setProducts(data.products); }
      catch { if (active) setLoadError(true); }
      finally { if (active) setLoading(false); }
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [query, category]);
  return (
    <main className="page-wrap shop-page">
      <div className="page-intro">
        <span className="eyebrow">THE VIRAR PANTRY</span>
        <h1>
          Good food, <em>right here.</em>
        </h1>
        <p>Thoughtful little things for everyday good living.</p>
      </div>
      <div className="shop-toolbar">
        <div className="shop-search">
          <Search size={17} />
          <input
            value={query}
            onChange={(e) =>
              setSearchParams((p) => {
                e.target.value
                  ? p.set("search", e.target.value)
                  : p.delete("search");
                return p;
              })
            }
            placeholder="Find something good…"
          />
        </div>
        <div className="filter-chips">
          <button
            className={!category ? "chip active" : "chip"}
            onClick={() =>
              setSearchParams((p) => {
                p.delete("category");
                return p;
              })
            }
          >
            All
          </button>
          {categories.map((item) => (
            <button
              key={item}
              className={category === item ? "chip active" : "chip"}
              onClick={() =>
                setSearchParams((p) => {
                  p.set("category", item);
                  return p;
                })
              }
            >
              {item}
            </button>
          ))}
        </div>
      </div>
      {loading ? <div className="empty-state">Loading the pantry…</div> : loadError ? <div className="empty-state">We couldn’t load products. Please try again.</div> : products.length ? (
        <div className="product-grid shop-grid">
          {products.map((product) => (
            <ProductCard key={product._id} product={product} add={add} decrement={decrement} cart={cart} cartReady={cartReady} />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          Nothing here just yet. Try another search.
        </div>
      )}
    </main>
  );
}
function ProductDetail({ add }) {
  const { id } = useParams();
  const [product, setProduct] = useState(null);
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  useEffect(() => {
    setLoading(true);
    setNotFound(false);
    api
      .get(`/products/${id}`)
      .then(({ data }) => setProduct(data))
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [id]);
  if (loading) return <div className="center-screen">Loading product…</div>;
  if (notFound || !product) return <div className="empty-state">We couldn’t find that product.<Link className="under-link" to="/shop">Back to the pantry <ArrowRight size={15}/></Link></div>;
  return (
    <main className="page-wrap detail-layout">
      <div className="detail-image">
        <img src={productImage(product)} alt={product.name} />
      </div>
      <div className="detail-copy">
        <span className="eyebrow">
          {product.category.toUpperCase()} · FARM SELECT
        </span>
        <h1>{product.name}</h1>
        <div className="detail-price">
          {money(product.price)} <small>/ pack</small>
        </div>
        <p>
          {product.description ||
            "Thoughtfully sourced from small farms, fresh and full of goodness."}
        </p>
        <div className="stock-note">
          <span
            className={product.stock ? "stock-dot" : "stock-dot muted"}
          ></span>
          {product.stock
            ? `In stock · ${product.stock} available`
            : "Currently out of stock"}
        </div>
        <div className="buy-row">
          <div className="quantity">
            <button disabled={qty <= 1} onClick={() => setQty(qty - 1)}>
              −
            </button>
            <span>{qty}</span>
            <button
              disabled={qty >= product.stock}
              onClick={() => setQty(qty + 1)}
            >
              +
            </button>
          </div>
          <button
            className="button button-dark grow"
            disabled={!product.stock}
            onClick={() => add(product, qty)}
          >
            Add to bag · {money(product.price * qty)} <ShoppingBag size={17} />
          </button>
        </div>
        <div className="detail-note">
          <Leaf size={18} />
          <span>
            Good things are grown slowly. Packed fresh, with no shortcuts.
          </span>
        </div>
      </div>
    </main>
  );
}
function Cart({ cart, setCart }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const update = (id, quantity) =>
    setCart((items) =>
      items
        .map((item) => (item._id === id ? { ...item, quantity } : item))
        .filter((item) => item.quantity > 0),
    );
  return (
    <main className="page-wrap cart-page">
      <div className="page-intro compact">
        <span className="eyebrow">YOUR LITTLE HARVEST</span>
        <h1>Your bag.</h1>
      </div>
      {!cart.length ? (
        <div className="empty-state">
          Your bag is waiting for something good.
          <Link to="/shop" className="under-link">
            Explore the pantry <ArrowRight size={15} />
          </Link>
        </div>
      ) : (
        <div className="cart-layout">
          <div className="cart-list">
            {cart.map((item) => (
              <div className="cart-item" key={item._id}>
                <img src={productImage(item)} alt={item.name} />
                <div className="cart-item-info">
                  <span>{item.category}</span>
                  <b>{item.name}</b>
                  <small>{money(item.price)} each</small>
                  <button
                    className="remove-link"
                    onClick={() => update(item._id, 0)}
                  >
                    Remove
                  </button>
                </div>
                <div className="quantity">
                  <button onClick={() => update(item._id, item.quantity - 1)}>
                    −
                  </button>
                  <span>{item.quantity}</span>
                  <button
                    disabled={item.quantity >= item.stock}
                    onClick={() => update(item._id, item.quantity + 1)}
                  >
                    +
                  </button>
                </div>
                <b className="line-total">
                  {money(item.price * item.quantity)}
                </b>
              </div>
            ))}
          </div>
          <aside className="summary-card">
            <h3>A little summary</h3>
            <div>
              <span>Subtotal</span>
              <b>{money(total)}</b>
            </div>
            <div>
              <span>Delivery</span>
              <span>Calculated at checkout</span>
            </div>
            <hr />
            <div className="summary-total">
              <span>Total</span>
              <b>{money(total)}</b>
            </div>
            <button
              className="button button-dark full"
              onClick={() =>
                user ? navigate("/checkout") : navigate("/login?next=/checkout")
              }
            >
              Continue to checkout <ArrowRight size={16} />
            </button>
            <small>Secure checkout · Freshness guaranteed</small>
          </aside>
        </div>
      )}
    </main>
  );
}
let razorpayScriptPromise;

function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve();
  if (!razorpayScriptPromise) {
    razorpayScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        razorpayScriptPromise = null;
        script.remove();
        reject(new Error("Razorpay Checkout could not load. Check your connection and try again."));
      };
      document.head.appendChild(script);
    });
  }
  return razorpayScriptPromise;
}

function Checkout({ cart, setCart }) {
  const [address, setAddress] = useState({
    name: "",
    phone: "",
    address: "",
    city: "",
    state: "",
    postalCode: "",
  });
  const [method, setMethod] = useState("cod");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const field = (key) => ({
    value: address[key],
    onChange: (e) => setAddress({ ...address, [key]: e.target.value }),
    required: true,
  });
  const submit = async (e) => {
    e.preventDefault();
    if (!cart.length) return;
    setBusy(true);
    try {
      const { data } = await api.post("/orders", {
        items: cart.map((item) => ({
          productId: item._id,
          quantity: item.quantity,
        })),
        paymentMethod: method,
        deliveryAddress: address,
      });
      if (method === "razorpay") {
        if (!data.razorpayOrder)
          throw new Error(
            "Online payments need Razorpay test keys. Choose cash on delivery or configure test keys.",
          );
        await loadRazorpayCheckout();
        const checkout = new window.Razorpay({
          key: data.razorpayOrder.keyId,
          order_id: data.razorpayOrder.id,
          amount: data.razorpayOrder.amount,
          currency: data.razorpayOrder.currency,
          name: "Virar Organics",
          description: data.order.orderNumber,
          handler: async (response) => {
            try {
              await api.post("/payments/verify", {
                ...response,
                orderId: data.order._id,
              });
              setCart([]);
              toast.success("Payment received — thank you!");
              navigate("/orders");
            } catch {
              toast.error("Payment verification is pending. Check My orders.");
              navigate("/orders");
            }
          },
          modal: {
            ondismiss: () => toast("Your order is reserved for up to 15 minutes while payment is pending."),
          },
        });
        checkout.on("payment.failed", () => {
          toast.error("Payment didn’t complete. Any reserved stock will be released automatically.");
          navigate("/orders");
        });
        checkout.open();
        setBusy(false);
        return;
      }
      setCart([]);
      toast.success("Order placed — thank you!");
      navigate("/orders");
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          error.message ||
          "Could not place your order",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="page-wrap checkout-page">
      <div className="page-intro compact">
        <span className="eyebrow">ALMOST THERE</span>
        <h1>Delivery details.</h1>
      </div>
      <form className="checkout-layout" onSubmit={submit}>
        <div className="form-card">
          <h3>Where should we send the good stuff?</h3>
          <div className="form-grid">
            <label>
              Full name
              <input {...field("name")} />
            </label>
            <label>
              Phone number
              <input {...field("phone")} inputMode="tel" />
            </label>
            <label className="span-2">
              Street address
              <input {...field("address")} />
            </label>
            <label>
              City
              <input {...field("city")} />
            </label>
            <label>
              State
              <input {...field("state")} />
            </label>
            <label>
              Postal code
              <input {...field("postalCode")} />
            </label>
          </div>
          <h3 className="payment-heading">How would you like to pay?</h3>
          <label className="radio-option">
            <input
              type="radio"
              checked={method === "cod"}
              onChange={() => setMethod("cod")}
            />{" "}
            Cash on delivery <span>Pay when your order arrives</span>
          </label>
          <label className="radio-option">
            <input
              type="radio"
              checked={method === "razorpay"}
              onChange={() => setMethod("razorpay")}
            />{" "}
            Online payment <span>Razorpay secure checkout · test mode</span>
          </label>
        </div>
        <aside className="summary-card">
          <h3>Your order</h3>
          {cart.map((item) => (
            <div key={item._id}>
              <span>
                {item.quantity} × {item.name}
              </span>
              <b>{money(item.price * item.quantity)}</b>
            </div>
          ))}
          <hr />
          <div className="summary-total">
            <span>Total</span>
            <b>{money(total)}</b>
          </div>
          <button
            disabled={busy || !cart.length}
            className="button button-dark full"
          >
            {busy ? "Placing order…" : "Place your order"}{" "}
            <ArrowRight size={16} />
          </button>
        </aside>
      </form>
    </main>
  );
}
function Login() {
  const { login, register } = useAuth();
  const [search] = useSearchParams();
  const [signup, setSignup] = useState(false);
  const [loginRole, setLoginRole] = useState("customer");
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    phone: "",
  });
  const navigate = useNavigate();
  const updateForm = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setAuthError(null);
  };
  const submit = async (e) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const user = signup
        ? await register(form)
        : await login(form.email, form.password, loginRole);
      toast.success(
        `Welcome${user.name ? `, ${user.name.split(" ")[0]}` : ""}`,
      );
      navigate(
        search.get("next") || (user.role === "customer" ? "/" : "/workspace"),
      );
    } catch (error) {
      const response = error.response;
      const code = response?.data?.code;
      const invalidField = response?.data?.issues?.[0]?.path?.[0];
      let message = response?.data?.message || "We couldn’t complete that request. Please try again.";
      let action = null;
      if (code === "INVALID_CREDENTIALS")
        message = "Invalid email or password. Please check your details and try again.";
      if (code === "ACCOUNT_NOT_FOUND" && loginRole === "customer") action = "signup";
      if (code === "ACCOUNT_EXISTS") action = "login";
      if (invalidField === "email") message = "Enter a valid email address, such as name@example.com.";
      if (invalidField === "password") message = signup ? "Your password must be at least 8 characters long." : "Enter your password and try again.";
      if (invalidField === "name") message = "Enter your name using at least 2 characters.";
      setAuthError({ message, action });
    }
  };
  return (
    <main className="auth-layout">
      <div className="auth-art">
        <div className="round-stamp">
          GOOD
          <br />
          GROWS
          <br />
          HERE <Leaf size={17} />
        </div>
        <span className="eyebrow">A LITTLE GOODNESS, EVERY DAY</span>
        <h2>
          Come on in.
          <br />
          <em>The good stuff's here.</em>
        </h2>
      </div>
      <form className="auth-card" onSubmit={submit}>
        <span className="eyebrow">
          {signup ? "JOIN OUR TABLE" : "WELCOME BACK"}
        </span>
        <h1>{signup ? "Create an account." : "Sign in."}</h1>
        <p>
          {signup
            ? "A few details and you’re part of the family."
            : "Your pantry is just a moment away."}
        </p>
        {!signup && (
          <div className="login-role-picker" role="group" aria-label="Sign in as">
            <span>Sign in as</span>
            <div className="login-role-options">
              {[
                ["customer", "Customer"],
                ["admin", "Admin"],
                ["sales", "Sales executive"],
              ].map(([role, label]) => (
                <button
                  key={role}
                  className={loginRole === role ? "login-role-option active" : "login-role-option"}
                  type="button"
                  aria-pressed={loginRole === role}
                  onClick={() => {
                    setLoginRole(role);
                    setAuthError(null);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        {signup && (
          <label>
            Your name
            <input
              required
              minLength="2"
              value={form.name}
              onChange={(e) => updateForm("name", e.target.value)}
            />
          </label>
        )}
        <label>
          Email address
          <input
            required
            type="email"
            value={form.email}
            onChange={(e) => updateForm("email", e.target.value)}
          />
        </label>
        {signup && (
          <label>
            Phone number
            <input
              value={form.phone}
              onChange={(e) => updateForm("phone", e.target.value)}
            />
          </label>
        )}
        <label>
          Password
          <span className="password-input-wrap">
            <input
              required
              minLength={signup ? 8 : 1}
              type={showPassword ? "text" : "password"}
              value={form.password}
              onChange={(e) => updateForm("password", e.target.value)}
              autoComplete={signup ? "new-password" : "current-password"}
            />
            <button
              className="password-visibility-toggle"
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((visible) => !visible)}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </span>
        </label>
        {authError && (
          <div className="auth-message" role="alert">
            <span>{authError.message}</span>
            {authError.action && (
              <button
                type="button"
                onClick={() => {
                  setSignup(authError.action === "signup");
                  setAuthError(null);
                }}
              >
                {authError.action === "signup" ? "Create an account" : "Sign in"}
              </button>
            )}
          </div>
        )}
        <button className="button button-dark full">
          {signup ? "Create account" : "Sign in"} <ArrowRight size={16} />
        </button>
        {(signup || loginRole === "customer") && (
          <div className="switch-auth">
            {signup ? "Already have an account?" : "New to the pantry?"}{" "}
            <button
              type="button"
              onClick={() => {
                setSignup(!signup);
                setAuthError(null);
              }}
            >
              {signup ? "Sign in" : "Create one"}
            </button>
          </div>
        )}
      </form>
    </main>
  );
}
function Bulk() {
  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    product: "",
    quantity: 10,
    message: "",
  });
  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post("/leads", { ...form, quantity: Number(form.quantity) });
      toast.success("Thanks! Our team will be in touch soon.");
      setForm({
        name: "",
        phone: "",
        email: "",
        product: "",
        quantity: 10,
        message: "",
      });
    } catch (error) {
      toast.error(
        error.response?.data?.message || "Could not send your enquiry",
      );
    }
  };
  return (
    <main className="bulk-page">
      <div className="bulk-copy">
        <span className="eyebrow">FOR THE BIGGER TABLE</span>
        <h1>
          Good things
          <br />
          are even better
          <br />
          <em>in good company.</em>
        </h1>
        <p>
          Stocking up for a café, shop, community kitchen or a very hungry
          family? Tell us a little about what you need. A real human from our
          team will get back to you.
        </p>
        <div className="bulk-perk">
          <Leaf />
          <span>
            <b>Thoughtful bulk pricing</b>
            <small>Fair prices for good ingredients.</small>
          </span>
        </div>
        <div className="bulk-perk">
          <Truck />
          <span>
            <b>Reliable farm-to-door</b>
            <small>We'll figure out the best way to get it to you.</small>
          </span>
        </div>
      </div>
      <form className="form-card bulk-form" onSubmit={submit}>
        <h2>Tell us what you have in mind.</h2>
        <div className="form-grid">
          <label>
            Your name
            <input
              required
              minLength="2"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label>
            Phone number
            <input
              required
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </label>
          <label className="span-2">
            Email address
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </label>
          <label>
            Product of interest
            <input
              value={form.product}
              onChange={(e) => setForm({ ...form, product: e.target.value })}
              placeholder="A little of everything…"
            />
          </label>
          <label>
            Rough quantity
            <input
              required
              type="number"
              min="1"
              value={form.quantity}
              onChange={(e) => setForm({ ...form, quantity: e.target.value })}
            />
          </label>
          <label className="span-2">
            Anything else?{" "}
            <textarea
              rows="3"
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
            />
          </label>
        </div>
        <button className="button button-dark full">
          Send my enquiry <ArrowRight size={16} />
        </button>
      </form>
    </main>
  );
}
function Orders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    api
      .get("/orders/mine")
      .then(({ data }) => setOrders(data))
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, []);
  return (
    <main className="page-wrap">
      <div className="page-intro compact">
        <span className="eyebrow"></span>
        <h1>
          Good things, <em>on their way.</em>
        </h1>
      </div>
      {loading ? <div className="empty-state">Loading your orders…</div> : loadError ? <div className="empty-state">We couldn’t load your orders. Please refresh and try again.</div> : orders.length ? (
        <div className="orders-list">
          {orders.map((order) => (
            <article className="order-card" key={order._id}>
              <div>
                <span className="eyebrow">{order.orderNumber}</span>
                <h3>
                  {new Date(order.createdAt).toLocaleDateString("en-IN", {
                    dateStyle: "long",
                    timeZone: "Asia/Kolkata",
                  })}
                </h3>
                <p>
                  {order.items
                    .map((item) => `${item.quantity} × ${item.name}`)
                    .join(" · ")}
                </p>
              </div>
              <div>
                <span className={`status-pill ${order.orderStatus}`}>
                  {order.orderStatus}
                </span>
                <p>
                  {order.paymentMethod.toUpperCase()} · {order.paymentStatus}
                </p>
                <b>{money(order.totalAmount)}</b>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          No orders yet. The good stuff is waiting.
          <Link to="/shop" className="under-link">
            Explore the pantry <ArrowRight size={15} />
          </Link>
        </div>
      )}
    </main>
  );
}
function Workspace() {
  const { user } = useAuth();
  const [tab, setTab] = useState("overview");
  const [dashboard, setDashboard] = useState(null);
  const [leads, setLeads] = useState([]);
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [followups, setFollowups] = useState(null);
  const [search, setSearch] = useState("");
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatus, setOrderStatus] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [productVisibility, setProductVisibility] = useState("all");
  const [salesUsers, setSalesUsers] = useState([]);
  const [productEditor, setProductEditor] = useState(undefined);
  const [restockTarget, setRestockTarget] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [selectedLead, setSelectedLead] = useState(null);
  const [leadStatus, setLeadStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const load = async () => {
    setLoading(true);
    try {
      if (user.role === "admin") {
        const { data } = await api.get("/admin/dashboard");
        setDashboard(data);
      }
      if (user.role === "admin" || user.role === "sales") {
        const [leadResponse, followResponse] = await Promise.all([
          api.get("/leads", { params: { search, status: leadStatus || undefined } }),
          user.role === "sales" ? api.get("/leads/follow-ups") : Promise.resolve(null),
        ]);
        setLeads(leadResponse.data);
        if (followResponse) setFollowups(followResponse.data);
      }
      if (user.role === "admin") {
        if (tab === "orders") {
          const { data } = await api.get("/orders", { params: { search: orderSearch || undefined, status: orderStatus || undefined } });
          setOrders(data);
        }
        if (tab === "products") {
          const [{ data: productData }, { data: categoryData }] = await Promise.all([
            api.get("/admin/products", { params: { search: productSearch || undefined, active: productVisibility } }),
            api.get("/admin/categories"),
          ]);
          setProducts(productData);
          setCategories(categoryData);
        }
      }
      if (user.role === "admin" && tab === "leads") {
        const { data } = await api.get("/admin/sales-users");
        setSalesUsers(data);
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not load workspace");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, [tab, search, leadStatus, orderSearch, orderStatus, productSearch, productVisibility]);
  const updateLead = async (id, data) => {
    try {
      const { data: updated } = await api.patch(`/leads/${id}`, data);
      await load();
      if (selectedLead?._id === id) setSelectedLead(updated);
      toast.success("Enquiry updated");
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not update enquiry");
      await load();
    }
  };
  const changeOrder = async (id, status) => {
    if (status === "cancelled" && !window.confirm("Cancel this order and release its reserved stock?")) return;
    try {
      await api.patch(`/orders/${id}/status`, { status });
      load();
      toast.success("Order updated");
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not update order");
    }
  };
  const saveProduct = async (form) => {
    try {
      const { _id, imagesText, ...fields } = form;
      const payload = { ...fields, price: Number(form.price), stock: Number(form.stock), images: imagesText.split("\n").map(image => image.trim()).filter(Boolean) };
      if (_id) await api.patch(`/products/${_id}`, payload);
      else await api.post("/products", payload);
      load();
      setProductEditor(undefined);
      toast.success(form._id ? "Product updated" : "Product added");
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not save product");
    }
  };
  const restockProduct = async (product, quantity) => {
    try {
      const { data } = await api.post(`/products/${product._id}/restock`, {
        quantity: Number(quantity),
      });
      await load();
      setRestockTarget(null);
      toast.success(`${product.name} stock updated to ${data.stock}`);
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not restock product");
    }
  };
  const archiveProduct = async (product) => {
    if (!window.confirm(`Archive “${product.name}”? It will no longer appear in the store.`)) return;
    try { await api.delete(`/products/${product._id}`); await load(); toast.success("Product archived"); }
    catch (error) { toast.error(error.response?.data?.message || "Could not archive product"); }
  };
  const openOrder = async (id) => {
    try { const { data } = await api.get(`/orders/${id}`); setSelectedOrder(data); }
    catch (error) { toast.error(error.response?.data?.message || "Could not load order details"); }
  };
  const openLead = async (id) => {
    try { const { data } = await api.get(`/leads/${id}`); setSelectedLead(data); }
    catch (error) { toast.error(error.response?.data?.message || "Could not load enquiry details"); }
  };
  return (
    <div className="workspace">
      <aside className="workspace-side">
        <Link className="brand" to="/workspace">
          <span className="brand-mark">
            <Sprout size={21} />
          </span>
          <span>
            virar<small>team workspace</small>
          </span>
        </Link>
        <span className="sidebar-label">WORKSPACE</span>
        <button
          className={tab === "overview" ? "side-link active" : "side-link"}
          onClick={() => setTab("overview")}
        >
          <Sprout size={17} />
          Overview
        </button>
        <button
          className={tab === "leads" ? "side-link active" : "side-link"}
          onClick={() => setTab("leads")}
        >
          <Leaf size={17} />
          Leads
        </button>
        {user.role === "sales" && (
          <button
            className={tab === "followups" ? "side-link active" : "side-link"}
            onClick={() => setTab("followups")}
          >
            <Truck size={17} />
            Follow-ups{" "}
            <span className="nav-count">{followups?.today?.length || 0}</span>
          </button>
        )}
        {user.role === "admin" && (
          <>
            <span className="sidebar-label">MANAGE</span>
            <button
              className={tab === "orders" ? "side-link active" : "side-link"}
              onClick={() => setTab("orders")}
            >
              <ShoppingBag size={17} />
              Orders
            </button>
            <button
              className={tab === "products" ? "side-link active" : "side-link"}
              onClick={() => setTab("products")}
            >
              <Sprout size={17} />
              Products
            </button>
          </>
        )}
      </aside>
      <main className="workspace-main">
        <div className="workspace-top">
          <div className="workspace-title-group">
            <div>
            <span className="eyebrow">
              GOOD MORNING, {user.name.split(" ")[0].toUpperCase()}
            </span>
            <h1>
              {tab === "overview"
                ? "Here’s the lay of the land."
                : tab === "leads"
                  ? "People interested in good."
                    : tab === "followups" && user.role === "sales"
                    ? "Keep the conversation going."
                    : tab === "orders"
                      ? "Orders from our community."
                      : "The Virar pantry."}
            </h1>
            </div>
            <button className="workspace-refresh" type="button" onClick={load} disabled={loading}>
              <RefreshCw size={15} className={loading ? "refresh-spinner" : ""} />
              <span>{loading ? "Refreshing" : "Refresh"}</span>
            </button>
          </div>
        </div>
        {loading && <div className="workspace-loading" role="status">Loading the latest workspace data…</div>}
        {tab === "overview" && user.role === "admin" && dashboard && (
          <>
            <div className="stats-grid">
              <Stat
                label="Orders today"
                value={dashboard.ordersToday}
                icon={<ShoppingBag />}
              />
              <Stat
                label="Revenue this month"
                value={money(dashboard.monthlyRevenue)}
                icon={<ArrowUpRight />}
              />
              <Stat
                label="New leads"
                value={dashboard.newLeads}
                icon={<Leaf />}
              />
              <Stat
                label="Products in pantry"
                value={dashboard.totalProducts}
                icon={<Sprout />}
              />
              <Stat
                label="Running low"
                value={dashboard.lowStock}
                icon={<ChevronDown />}
              />
            </div>
            <div className="workspace-panels admin-overview-panels">
              <div className="panel">
                <div className="panel-head">
                  <h2>Recent orders</h2>
                  <button onClick={() => setTab("orders")}>
                    See all <ArrowRight size={15} />
                  </button>
                </div>
                {dashboard.recentOrders?.length ? (
                  dashboard.recentOrders.map((order) => (
                    <div className="mini-row" key={order._id}>
                      <span className="row-avatar">
                        {order.customer?.name?.[0] || "C"}
                      </span>
                      <span>
                        <b>{order.customer?.name || "Customer"}</b>
                        <small>{order.orderNumber}</small>
                      </span>
                      <span className={`status-pill ${order.orderStatus}`}>
                        {order.orderStatus}
                      </span>
                      <b>{money(order.totalAmount)}</b>
                    </div>
                  ))
                ) : (
                  <div className="empty-inline">
                    New orders will show up here.
                  </div>
                )}
              </div>
            </div>
          </>
        )}
        {tab === "overview" && user.role === "sales" && (
          <div className="panel">
            <div className="panel-head">
              <h2>Your open leads</h2>
              <button onClick={() => setTab("leads")}>
                See leads <ArrowRight size={15} />
              </button>
            </div>
            <Leads leads={leads} update={updateLead} open={openLead} admin={false} salesUsers={salesUsers} />
          </div>
        )}
        {tab === "leads" && (
          <div className="panel">
            <div className="panel-head">
              <h2>Enquiries</h2>
              <div className="management-tools">
                <input className="table-search" placeholder="Search people or products…" value={search} onChange={(e) => setSearch(e.target.value)} />
                <select value={leadStatus} onChange={event => setLeadStatus(event.target.value)}><option value="">All statuses</option><option value="new">New</option><option value="contacted">Contacted</option><option value="converted">Converted</option><option value="lost">Lost</option></select>
              </div>
            </div>
            <Leads leads={leads} update={updateLead} open={openLead} admin={user.role === "admin"} salesUsers={salesUsers} />
          </div>
        )}
        {tab === "followups" && user.role === "sales" && (
          <div className="followup-columns">
            <FollowList title="Today" rows={followups?.today} />
            <FollowList title="Overdue" rows={followups?.overdue} />
            <FollowList title="Coming up" rows={followups?.upcoming} />
          </div>
        )}
        {tab === "orders" && (
          <div className="panel">
            <div className="panel-head">
              <h2>All orders</h2>
              <div className="management-tools">
                <input className="table-search" placeholder="Search order or customer…" value={orderSearch} onChange={event => setOrderSearch(event.target.value)} />
                <select value={orderStatus} onChange={event => setOrderStatus(event.target.value)}>
                  <option value="">All statuses</option><option value="pending">Pending</option><option value="paid">Paid</option><option value="shipped">Shipped</option><option value="delivered">Delivered</option><option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ORDER</th>
                    <th>CUSTOMER</th>
                    <th>DATE</th>
                    <th>TOTAL</th>
                    <th>PAYMENT</th>
                    <th>STATUS</th>
                    <th>ACTION</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => (
                    <tr key={order._id}>
                      <td>{order.orderNumber}</td>
                      <td>{order.customer?.name}</td>
                      <td>
                        {new Date(order.createdAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}
                      </td>
                      <td>{money(order.totalAmount)}</td>
                      <td>{order.paymentMethod.toUpperCase()} · {order.paymentStatus}</td>
                      <td>
                        <span className={`status-pill ${order.orderStatus}`}>
                          {order.orderStatus}
                        </span>
                      </td>
                      <td>
                        <div className="order-action-group">
                        {order.orderStatus === "pending" || order.orderStatus === "paid" || order.orderStatus === "shipped" ? (
                          <select
                            className="order-status-select"
                            value=""
                            aria-label={`Change status for order ${order.orderNumber}`}
                            onChange={(e) =>
                              changeOrder(order._id, e.target.value)
                            }
                          >
                            <option value="">Update</option>
                            {order.orderStatus === "pending" && order.paymentMethod === "cod" && <option value="paid">Mark paid</option>}
                            {order.orderStatus === "pending" && order.paymentStatus === "unpaid" && <option value="cancelled">Cancel</option>}
                            {order.orderStatus === "paid" && <option value="shipped">Ship</option>}
                            {order.orderStatus === "shipped" && (
                              <option value="delivered">Deliver</option>
                            )}
                          </select>
                        ) : (
                          "—"
                        )}
                        <button className="order-details-button" type="button" onClick={() => openOrder(order._id)}>Details</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!orders.length && <div className="empty-inline">No orders match this search yet.</div>}
            </div>
          </div>
        )}
        {tab === "products" && (
          <div className="panel">
            <div className="panel-head">
              <h2>Manage products</h2>
              <div className="management-tools">
                <input className="table-search" placeholder="Search products…" value={productSearch} onChange={event => setProductSearch(event.target.value)} />
                <select value={productVisibility} onChange={event => setProductVisibility(event.target.value)}>
                  <option value="all">All products</option><option value="true">Active</option><option value="false">Archived</option>
                </select>
                <button className="button button-dark small-button" onClick={() => setProductEditor({ name: "", description: "", category: "", price: "", stock: "0", imagesText: "", isActive: true })}>Add product +</button>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>PRODUCT</th><th>CATEGORY</th><th>PRICE</th><th>STOCK</th><th>VISIBILITY</th><th>ACTION</th></tr></thead>
                <tbody>
                  {products.map(product => (
                    <tr key={product._id}>
                      <td><b>{product.name}</b></td><td>{product.category}</td><td>{money(product.price)}</td><td>{product.stock}</td><td>{product.isActive ? "Active" : "Archived"}</td>
                      <td className="action-cell"><button className="restock-button" onClick={() => setRestockTarget(product)}>Restock</button><button className="remove-link" onClick={() => setProductEditor({ ...product, imagesText: (product.images || []).join("\n") })}>Edit</button>{product.isActive ? <button className="remove-link" onClick={() => archiveProduct(product)}>Archive</button> : <button className="remove-link" onClick={async () => { try { await api.patch(`/products/${product._id}`, { isActive: true }); await load(); toast.success("Product restored to the store"); } catch (error) { toast.error(error.response?.data?.message || "Could not restore product"); } }}>Restore</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!products.length && <div className="empty-inline">No products match these filters.</div>}
            </div>
          </div>
        )}
        {productEditor && <ProductEditor product={productEditor} categories={categories} close={() => setProductEditor(undefined)} save={saveProduct} />}
        {restockTarget && <RestockEditor product={restockTarget} close={() => setRestockTarget(null)} save={restockProduct} />}
        {selectedOrder && <OrderDetails order={selectedOrder} close={() => setSelectedOrder(null)} />}
        {selectedLead && <LeadDetails lead={selectedLead} close={() => setSelectedLead(null)} update={updateLead} />}
      </main>
    </div>
  );
}
function Stat({ label, value, icon }) {
  return (
    <div className="stat-card">
      <div className="stat-icon">{icon}</div>
      <span>{label}</span>
      <b>{value}</b>
      <small>Live from the Virar pantry</small>
    </div>
  );
}
function ProductEditor({ product, categories, close, save }) {
  const [form, setForm] = useState(product);
  const [busy, setBusy] = useState(false);
  const change = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    await save(form);
    setBusy(false);
  };
  return (
    <div className="modal-backdrop" role="presentation">
      <form className="management-modal" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="product-editor-title">
        <div className="modal-heading"><div><span className="eyebrow">PANTRY MANAGEMENT</span><h2 id="product-editor-title">{form._id ? "Edit product" : "Add a product"}</h2></div><button type="button" className="icon-btn" onClick={close} aria-label="Close">×</button></div>
        <div className="editor-grid">
          <label>Product name<input required minLength="2" maxLength="120" value={form.name} onChange={event => change("name", event.target.value)} /></label>
          <label>Category<input required list="product-categories" maxLength="80" value={form.category} onChange={event => change("category", event.target.value)} /><datalist id="product-categories">{categories.map(category => <option value={category} key={category} />)}</datalist></label>
          <label>Price (₹)<input required type="number" min="0.01" step="0.01" value={form.price} onChange={event => change("price", event.target.value)} /></label>
          <label>Stock quantity<input required type="number" min="0" step="1" value={form.stock} onChange={event => change("stock", event.target.value)} /></label>
          <label className="editor-span">Description<textarea rows="4" maxLength="5000" value={form.description || ""} onChange={event => change("description", event.target.value)} /></label>
          <label className="editor-span">Image URLs <small>One public image URL per line (up to 10).</small><textarea rows="3" value={form.imagesText} onChange={event => change("imagesText", event.target.value)} placeholder="https://example.com/product.jpg" /></label>
          {form._id && <label className="active-toggle"><input type="checkbox" checked={form.isActive} onChange={event => change("isActive", event.target.checked)} /> Show in storefront</label>}
        </div>
        <div className="modal-actions"><button type="button" className="button button-light" onClick={close}>Cancel</button><button disabled={busy} className="button button-dark">{busy ? "Saving…" : "Save product"}</button></div>
      </form>
    </div>
  );
}
function RestockEditor({ product, close, save }) {
  const [quantity, setQuantity] = useState("1");
  const [busy, setBusy] = useState(false);
  const received = Number(quantity) || 0;
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    await save(product, received);
    setBusy(false);
  };
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) close(); }}>
      <form className="management-modal restock-modal" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="restock-title">
        <div className="modal-heading">
          <div><span className="eyebrow">INVENTORY UPDATE</span><h2 id="restock-title">Restock {product.name}</h2></div>
          <button type="button" className="icon-btn" onClick={close} aria-label="Close" disabled={busy}>×</button>
        </div>
        <p className="restock-explanation">Enter the number of units received. We’ll add them to the current stock.</p>
        <div className="restock-stock-summary"><span>Current stock</span><b>{product.stock}</b></div>
        <label className="restock-quantity">Units received<input autoFocus required type="number" min="1" max="1000000" step="1" value={quantity} onChange={event => setQuantity(event.target.value)} /></label>
        <div className="restock-stock-summary restock-new-stock"><span>Stock after restock</span><b>{product.stock + received}</b></div>
        <div className="modal-actions"><button type="button" className="button button-light" onClick={close} disabled={busy}>Cancel</button><button disabled={busy || received < 1 || !Number.isInteger(received) || received > 1000000} className="button button-dark">{busy ? "Updating…" : "Add to stock"}</button></div>
      </form>
    </div>
  );
}
function OrderDetails({ order, close }) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="management-modal" role="dialog" aria-modal="true" aria-labelledby="order-detail-title">
        <div className="modal-heading"><div><span className="eyebrow">{order.orderNumber}</span><h2 id="order-detail-title">Order details</h2></div><button className="icon-btn" onClick={close} aria-label="Close">×</button></div>
        <div className="detail-summary"><div><b>{order.customer?.name}</b><span>{order.customer?.email}</span><span>{order.customer?.phone}</span></div><div><span>Placed {new Date(order.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</span><span>{order.paymentMethod.toUpperCase()} · {order.paymentStatus}</span><span className={`status-pill ${order.orderStatus}`}>{order.orderStatus}</span></div></div>
        <h3>Items</h3><div className="detail-items">{order.items.map((item, index) => <div key={`${item.product}-${index}`}><span>{item.quantity} × {item.name}</span><b>{money(item.price * item.quantity)}</b></div>)}</div>
        <div className="detail-total"><span>Total</span><b>{money(order.totalAmount)}</b></div>
        <h3>Delivery address</h3><p className="detail-address">{order.deliveryAddress.name} · {order.deliveryAddress.phone}<br />{order.deliveryAddress.address}, {order.deliveryAddress.city}, {order.deliveryAddress.state} {order.deliveryAddress.postalCode}</p>
        <h3>Order activity</h3><div className="activity-list">{(order.statusHistory || []).map((entry, index) => <div key={`${entry.status}-${index}`}><span className="follow-dot" /><span><b>{entry.status}</b><small>{entry.note} · {new Date(entry.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</small></span></div>)}</div>
      </div>
    </div>
  );
}
function LeadDetails({ lead, close, update }) {
  const [body, setBody] = useState("");
  const [notes, setNotes] = useState(lead.notes || []);
  const [busy, setBusy] = useState(false);
  const addNote = async event => {
    event.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try { const { data } = await api.post(`/leads/${lead._id}/notes`, { body: body.trim() }); setNotes(data.notes); setBody(""); toast.success("Internal note saved"); }
    catch (error) { toast.error(error.response?.data?.message || "Could not save note"); }
    finally { setBusy(false); }
  };
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="management-modal" role="dialog" aria-modal="true" aria-labelledby="lead-detail-title">
        <div className="modal-heading"><div><span className="eyebrow">BULK ORDER ENQUIRY</span><h2 id="lead-detail-title">{lead.name}</h2></div><button className="icon-btn" onClick={close} aria-label="Close">×</button></div>
        <div className="detail-summary"><div><b>{lead.phone}</b><span>{lead.email || "No email provided"}</span></div><div><span>{lead.product || "General enquiry"} · {lead.quantity} requested</span><span>Received {new Date(lead.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</span><span className={`status-pill ${lead.status}`}>{lead.status}</span></div></div>
        <h3>Message</h3><p className="detail-address">{lead.message || "No message provided."}</p>
        <h3>Internal notes</h3><div className="activity-list">{notes.map((entry, index) => <div key={`${entry._id || entry.createdAt}-${index}`}><span className="follow-dot"/><span><b>{entry.author?.name || "Team member"}</b><small>{entry.body} · {new Date(entry.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</small></span></div>)}{!notes.length && <small className="empty-inline">No internal notes yet.</small>}</div>
        <form className="note-form" onSubmit={addNote}><label>Add an internal note<textarea rows="3" maxLength="2000" value={body} onChange={event => setBody(event.target.value)} required /></label><button className="button button-dark small-button" disabled={busy}>{busy ? "Saving…" : "Save note"}</button></form>
      </div>
    </div>
  );
}
function Leads({ leads, update, open, admin, salesUsers }) {
  const transitions = { new: ["contacted", "lost"], contacted: ["converted", "lost"], converted: [], lost: [] };
  const dateInput = value => {
    if (!value) return "";
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
    const fields = Object.fromEntries(parts.filter(part => part.type !== "literal").map(part => [part.type, part.value]));
    return `${fields.year}-${fields.month}-${fields.day}`;
  };
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>CONTACT</th>
            <th>INTEREST</th>
            <th>QUANTITY</th>
            <th>STATUS</th>
            <th>FOLLOW-UP</th>
            <th>ACTION</th>
          </tr>
        </thead>
        <tbody>
          {leads.map((lead) => (
            <tr key={lead._id}>
              <td>
                <button className="lead-open" onClick={() => open(lead._id)}>{lead.name}</button>
                <small className="cell-sub">
                  {lead.phone} {lead.email && `· ${lead.email}`}
                </small>
              </td>
              <td>{lead.product || "General enquiry"}</td>
              <td>{lead.quantity}</td>
              <td>
                <select
                  value={lead.status}
                  onChange={(e) => update(lead._id, { status: e.target.value })}
                >
                  <option value="new">New</option>
                  {transitions[lead.status].map(status => <option value={status} key={status}>{status[0].toUpperCase() + status.slice(1)}</option>)}
                </select>
              </td>
              <td>
                <input
                  type="date"
                  value={
                    dateInput(lead.followUpDate)
                  }
                  onChange={(e) =>
                    update(lead._id, { followUpDate: e.target.value || null })
                  }
                />
              </td>
              <td>
                <button className="remove-link" onClick={() => open(lead._id)}>Details · {lead.notes?.length || 0} notes</button>
                {admin && <select aria-label={`Assign ${lead.name}`} value={lead.assignedTo?._id || ""} onChange={event => update(lead._id, { assignedTo: event.target.value || null })}><option value="">Unassigned</option>{salesUsers.map(executive => <option key={executive._id} value={executive._id}>{executive.name}</option>)}</select>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!leads.length && (
        <div className="empty-inline">No enquiries match this view yet.</div>
      )}
    </div>
  );
}
function FollowList({ title, rows = [] }) {
  return (
    <div className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        <span className="nav-count">{rows.length}</span>
      </div>
      {rows.length ? (
        rows.map((lead) => (
          <div className="follow-card" key={lead._id}>
            <span className="eyebrow">{lead.product || "GENERAL ENQUIRY"}</span>
            <b>{lead.name}</b>
            <span>
              {lead.phone} · {lead.quantity} requested
            </span>
            <small>{lead.message}</small>
          </div>
        ))
      ) : (
        <div className="empty-inline">No follow-ups here.</div>
      )}
    </div>
  );
}
function readStoredCart(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter((item) =>
      item &&
      typeof item._id === "string" &&
      Number.isFinite(item.price) &&
      Number.isInteger(item.quantity) &&
      item.quantity > 0,
    );
  } catch {
    return [];
  }
}
export default function App() {
  const { user, ready: authReady } = useAuth();
  const userId = user?._id || user?.id;
  const cartStorageKey = userId ? `vo-cart:user:${userId}` : "vo-cart:guest";
  const [cart, setCart] = useState([]);
  const [cartLoadedFor, setCartLoadedFor] = useState("vo-cart:guest");
  useEffect(() => {
    try {
      localStorage.removeItem("vo-cart");
      localStorage.removeItem("vo-cart:guest");
    } catch {
    }
  }, []);
  useEffect(() => {
    if (!authReady || cartLoadedFor === cartStorageKey) return;
    setCart(readStoredCart(cartStorageKey));
    setCartLoadedFor(cartStorageKey);
  }, [authReady, cartLoadedFor, cartStorageKey]);
  useEffect(() => {
    if (cartLoadedFor !== cartStorageKey) return;
    try {
      localStorage.setItem(cartStorageKey, JSON.stringify(cart));
    } catch {
    }
  }, [cart, cartLoadedFor, cartStorageKey]);
  const cartReady = authReady && cartLoadedFor === cartStorageKey;
  const visibleCart = cartReady && user?.role === "customer" ? cart : [];
  const add = (product, quantity = 1, notify = true) => {
    if (!user || user.role !== "customer") {
      toast.error("Please sign in with a customer account to add items to your bag.");
      return;
    }
    if (!product.stock) return toast.error("This product is out of stock");
    setCart((items) => {
      const existing = items.find((item) => item._id === product._id);
      if (existing && existing.quantity + quantity > product.stock) {
        toast.error("That’s all the stock currently available");
        return items;
      }
      if (notify) toast.success(`${product.name} added to your bag`);
      return existing
        ? items.map((item) =>
            item._id === product._id
              ? { ...item, quantity: item.quantity + quantity }
              : item,
          )
        : [...items, { ...product, quantity }];
    });
  };
  const decrement = (product) => {
    setCart((items) =>
      items
        .map((item) =>
          item._id === product._id
            ? { ...item, quantity: item.quantity - 1 }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  };
  return (
    <Shell count={visibleCart.reduce((sum, item) => sum + item.quantity, 0)}>
      <Routes>
        <Route path="/" element={<StorefrontRoute><Home add={add} decrement={decrement} cart={visibleCart} cartReady={cartReady} /></StorefrontRoute>} />
        <Route path="/story" element={<StorefrontRoute><StoryPage /></StorefrontRoute>} />
        <Route path="/shop" element={<StorefrontRoute><Shop add={add} decrement={decrement} cart={visibleCart} cartReady={cartReady} /></StorefrontRoute>} />
        <Route path="/product/:id" element={<StorefrontRoute><ProductDetail add={add} /></StorefrontRoute>} />
        <Route path="/cart" element={<StorefrontRoute><Cart cart={visibleCart} setCart={setCart} /></StorefrontRoute>} />
        <Route
          path="/checkout"
          element={
            <Protected roles={["customer"]}>
              <Checkout cart={visibleCart} setCart={setCart} />
            </Protected>
          }
        />
        <Route
          path="/orders"
          element={
            <Protected roles={["customer"]}>
              <Orders />
            </Protected>
          }
        />
        <Route path="/login" element={<Login />} />
        <Route path="/bulk" element={<StorefrontRoute><Bulk /></StorefrontRoute>} />
        <Route
          path="/workspace"
          element={
            <Protected roles={["admin", "sales"]}>
              <Workspace />
            </Protected>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  );
}
