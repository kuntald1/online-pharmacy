import { NavLink, useLocation } from "react-router-dom";
import { useState } from "react";
import {
  LayoutDashboard, Package, FolderTree, Tags, Image as ImageIcon,
  ClipboardList, ShieldCheck, Send, ChevronRight, LogOut,
  Users, Boxes, Ticket, Megaphone, BarChart3, FileText, Settings as SettingsIcon, Star, Stethoscope, MapPin, RotateCcw, ScanLine, Pill, Layers, Truck, PackageCheck, ArrowLeftRight, Warehouse, AlertTriangle, PieChart as PieChartIcon, BookOpen, SlidersHorizontal, PanelLeftClose, PanelLeftOpen,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import Logo from "./Logo";

const NAV_SECTIONS = [
  {
    label: "Overview",
    items: [{ to: "/", label: "Dashboard", icon: LayoutDashboard, end: true }],
  },
  {
    label: "Catalog",
    items: [
      { to: "/products", label: "Products", icon: Package },
      { to: "/categories", label: "Categories", icon: FolderTree },
      { to: "/brands", label: "Brands", icon: Tags },
      { to: "/banners", label: "Banners", icon: ImageIcon },
      { to: "/health-packages", label: "Health Packages", icon: Stethoscope },
      { to: "/delivery-zones", label: "Delivery Zones", icon: MapPin },
      { to: "/inventory", label: "Inventory", icon: Boxes },
      { to: "/stock-verification", label: "Stock Verification", icon: ScanLine },
      { to: "/reviews", label: "Reviews", icon: Star },
    ],
  },
  {
    label: "Stock Management",
    items: [
      { to: "/medicines", label: "Medicine Master", icon: Pill, stockOnly: true },
      { to: "/grns", label: "Stock Receiving (GRN)", icon: PackageCheck, stockOnly: true },
      { to: "/current-stock", label: "Current Stock", icon: Boxes, stockOnly: true },
      { to: "/batches", label: "Batches", icon: Layers, stockOnly: true },
      { to: "/adjustments", label: "Stock Adjustment", icon: SlidersHorizontal, stockOnly: true },
      { to: "/stock-transfer", label: "Stock Transfer", icon: ArrowLeftRight, stockOnly: true },
      { to: "/reorder", label: "Reorder Level (ROL)", icon: AlertTriangle, stockOnly: true },
      { to: "/stock-reports", label: "Stock Reports", icon: PieChartIcon, stockOnly: true },
      { to: "/racks", label: "Rack Master", icon: Warehouse, stockOnly: true },
      { to: "/vendors", label: "Vendor Master", icon: Truck, stockOnly: true },
      { to: "/vendor-ledger", label: "Vendor Ledger", icon: BookOpen, stockOnly: true },
    ],
  },
  {
    label: "Channels",
    items: [
      {
        label: "Orders",
        icon: ClipboardList,
        children: [
          { to: "/orders/b2c", label: "B2C Orders" },
          { to: "/orders/b2b", label: "B2B Orders" },
          { to: "/orders/cnf", label: "CNF Orders" },
        ],
      },
      { to: "/b2b-applications", label: "B2B Applications", icon: ShieldCheck },
      { to: "/cnf-leads", label: "CNF Requests", icon: Send },
      { to: "/prescriptions", label: "Prescriptions", icon: FileText },
      { to: "/returns", label: "Returns", icon: RotateCcw },
      { to: "/customers", label: "Customers", icon: Users },
    ],
  },
  {
    label: "Grow",
    items: [
      { to: "/coupons", label: "Offers & Coupons", icon: Ticket },
      { to: "/marketing", label: "Marketing", icon: Megaphone },
      { to: "/reports", label: "Reports", icon: BarChart3 },
    ],
  },
  {
    label: "Site",
    items: [
      { to: "/cms", label: "CMS", icon: FileText },
      { to: "/users", label: "Users", icon: Users },
      { to: "/settings", label: "Settings", icon: SettingsIcon },
    ],
  },
];

// Set VITE_STOCK_ONLY=true at build time (stock.healthycianlab.com) to show
// only these links. The default build (flag unset) keeps the full menu.
const STOCK_ONLY = import.meta.env.VITE_STOCK_ONLY === "true";
const STOCK_ONLY_LINKS = ["/", "/stock-verification", "/medicines", "/grns", "/current-stock", "/batches", "/adjustments", "/stock-transfer", "/stock-reports", "/reorder", "/racks", "/vendors", "/vendor-ledger", "/users", "/settings"];
const VISIBLE_SECTIONS = STOCK_ONLY
  ? NAV_SECTIONS
      .map((section) => ({ ...section, items: section.items.filter((item) => STOCK_ONLY_LINKS.includes(item.to)) }))
      .filter((section) => section.items.length > 0)
  : NAV_SECTIONS
      .map((section) => ({ ...section, items: section.items.filter((item) => !item.stockOnly) }))
      .filter((section) => section.items.length > 0);

function OrdersGroup({ item, collapsed, onExpand }) {
  const location = useLocation();
  const isActiveGroup = item.children.some((c) => location.pathname === c.to);
  const [open, setOpen] = useState(isActiveGroup);
  const Icon = item.icon;

  return (
    <div>
      <button
        title={collapsed ? item.label : undefined}
        onClick={() => (collapsed ? onExpand() : setOpen((o) => !o))}
        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${collapsed ? "justify-center" : ""} ${
          isActiveGroup ? "bg-teal text-white shadow-sm" : "text-ink-soft hover:bg-bg hover:text-ink"
        }`}
      >
        <Icon size={17} strokeWidth={2} />
        {!collapsed && <span className="flex-1 text-left">{item.label}</span>}
        {!collapsed && <ChevronRight size={14} className={`transition-transform ${open ? "rotate-90" : ""}`} />}
      </button>
      {open && !collapsed && (
        <div className="ml-[26px] mt-0.5 flex flex-col gap-0.5 border-l border-border pl-3">
          {item.children.map((child) => (
            <NavLink
              key={child.to}
              to={child.to}
              className={({ isActive }) =>
                `px-3 py-1.5 rounded-lg text-sm transition-colors ${
                  isActive ? "bg-teal text-white font-medium shadow-sm" : "text-ink-soft hover:bg-bg hover:text-ink"
                }`
              }
            >
              {child.label}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Sidebar() {
  const { user, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem("sidebar_collapsed") === "1"; } catch { return false; }
  });
  function toggle() {
    setCollapsed((c) => {
      try { localStorage.setItem("sidebar_collapsed", c ? "0" : "1"); } catch { /* storage unavailable */ }
      return !c;
    });
  }
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <aside className={`${collapsed ? "w-[72px]" : "w-64"} shrink-0 bg-sidebar border-r border-border flex flex-col h-screen sticky top-0 transition-[width] duration-200`}>
      <div
        className={`h-[106px] flex items-center ${collapsed ? "justify-center px-2" : "justify-between px-6"}`}
        style={{ background: import.meta.env.VITE_STOCK_ONLY === "true" ? "#2F6B52" : "linear-gradient(135deg, #1FAFE8 0%, #02A694 100%)" }}
      >
        {!collapsed && (
          <div className="flex flex-col items-start gap-1.5 min-w-0">
            <Logo size="md" chip />
            <p className="text-xs text-white/80">Admin console</p>
          </div>
        )}
        <button
          onClick={toggle}
          title={collapsed ? "Expand menu" : "Collapse menu"}
          aria-label={collapsed ? "Expand menu" : "Collapse menu"}
          className="h-9 w-9 shrink-0 flex items-center justify-center rounded-lg text-white hover:bg-white/15 transition-colors"
        >
          <ToggleIcon size={20} />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-4">
        {VISIBLE_SECTIONS.map((section) => (
          <div key={section.label} className="mb-5">
            {collapsed ? (
              <div className="mx-4 mb-2 border-t border-border" />
            ) : (
              <p className="px-6 text-[11px] uppercase tracking-wider text-ink-soft/70 font-medium mb-2">
                {section.label}
              </p>
            )}
            <div className="flex flex-col gap-0.5 px-3">
              {section.items.map((item) =>
                item.children ? (
                  <OrdersGroup key={item.label} item={item} collapsed={collapsed} onExpand={toggle} />
                ) : (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    title={collapsed ? item.label : undefined}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${collapsed ? "justify-center" : ""} ${
                        isActive
                          ? "bg-teal text-white shadow-sm"
                          : "text-ink-soft hover:bg-bg hover:text-ink"
                      }`
                    }
                  >
                    <item.icon size={collapsed ? 20 : 17} strokeWidth={2} />
                    {!collapsed && item.label}
                  </NavLink>
                )
              )}
            </div>
          </div>
        ))}
      </nav>

      <div className="px-4 py-4 border-t border-border">
        <div className={`flex items-center gap-3 mb-2 ${collapsed ? "justify-center" : "px-2"}`} title={collapsed ? user?.name : undefined}>
          <div className="h-8 w-8 rounded-full bg-teal-light text-teal-dark flex items-center justify-center text-sm font-semibold shrink-0">
            {user?.name?.[0]?.toUpperCase() || "A"}
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink truncate">{user?.name}</p>
              <p className="text-xs text-ink-soft">Administrator</p>
            </div>
          )}
        </div>
        <button
          onClick={logout}
          title={collapsed ? "Sign out" : undefined}
          className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs font-medium text-ink-soft hover:bg-bg hover:text-ink transition-colors ${collapsed ? "justify-center" : ""}`}
        >
          <LogOut size={14} />
          {!collapsed && "Sign out"}
        </button>
      </div>
    </aside>
  );
}
