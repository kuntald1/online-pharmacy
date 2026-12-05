import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";

import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Users from "./pages/Users";
import StockLogin from "./pages/StockLogin";
import Medicines from "./pages/Medicines";
import CurrentStock from "./pages/CurrentStock";
import Batches from "./pages/Batches";
import Grns from "./pages/Grns";
import VendorLedger from "./pages/VendorLedger";
import StockTransfer from "./pages/StockTransfer";
import StockReports from "./pages/StockReports";
import Racks from "./pages/Racks";
import ReorderLevel from "./pages/ReorderLevel";
import PublicReorder from "./pages/PublicReorder";
import Vendors from "./pages/Vendors";
import Adjustments from "./pages/Adjustments";
import StockDashboard from "./pages/StockDashboard";

const STOCK_ONLY = import.meta.env.VITE_STOCK_ONLY === "true";
const HomePage = STOCK_ONLY ? StockDashboard : Dashboard;
const LoginPage = STOCK_ONLY ? StockLogin : Login;
import Products from "./pages/Products";
import Categories from "./pages/Categories";
import Brands from "./pages/Brands";
import Banners from "./pages/Banners";
import HealthPackages from "./pages/HealthPackages";
import DeliveryZones from "./pages/DeliveryZones";
import B2BApplications from "./pages/B2BApplications";
import CNFLeads from "./pages/CNFLeads";
import Prescriptions from "./pages/Prescriptions";
import Returns from "./pages/Returns";
import B2COrders from "./pages/B2COrders";
import B2BOrders from "./pages/B2BOrders";
import CNFOrders from "./pages/CNFOrders";
import Customers from "./pages/Customers";
import Inventory from "./pages/Inventory";
import Reviews from "./pages/Reviews";
import Coupons from "./pages/Coupons";
import Marketing from "./pages/Marketing";
import Reports from "./pages/Reports";
import CMS from "./pages/CMS";
import Settings from "./pages/Settings";
import StockVerification from "./pages/StockVerification";
import StripScan from "./pages/StripScan";

// In the stock-only build, pages of the full pharmacy admin are hidden from
// the menu — this also stops them being opened by typing the URL.
const STOCK_ONLY_PATHS = ["/", "/login", "/stock-verification", "/medicines", "/grns", "/current-stock", "/batches", "/adjustments", "/stock-transfer", "/stock-reports", "/reorder", "/racks", "/vendors", "/vendor-ledger", "/users", "/settings"];
function StockOnlyGuard({ children }) {
  const { pathname } = useLocation();
  if (import.meta.env.VITE_STOCK_ONLY === "true") {
    const ok = STOCK_ONLY_PATHS.some((p) => pathname === p || (p !== "/" && pathname.startsWith(p + "/")));
    if (!ok) return <Navigate to="/" replace />;
  }
  return children;
}

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.PROD ? '/admin' : '/'}>
      <AuthProvider>
        <StockOnlyGuard>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<ProtectedRoute><HomePage /></ProtectedRoute>} />
          <Route path="/products" element={<ProtectedRoute><Products /></ProtectedRoute>} />
          <Route path="/categories" element={<ProtectedRoute><Categories /></ProtectedRoute>} />
          <Route path="/brands" element={<ProtectedRoute><Brands /></ProtectedRoute>} />
          <Route path="/banners" element={<ProtectedRoute><Banners /></ProtectedRoute>} />
          <Route path="/health-packages" element={<ProtectedRoute><HealthPackages /></ProtectedRoute>} />
          <Route path="/delivery-zones" element={<ProtectedRoute><DeliveryZones /></ProtectedRoute>} />
          <Route path="/inventory" element={<ProtectedRoute><Inventory /></ProtectedRoute>} />
          <Route path="/reviews" element={<ProtectedRoute><Reviews /></ProtectedRoute>} />
          <Route path="/orders/b2c" element={<ProtectedRoute><B2COrders /></ProtectedRoute>} />
          <Route path="/orders/b2b" element={<ProtectedRoute><B2BOrders /></ProtectedRoute>} />
          <Route path="/orders/cnf" element={<ProtectedRoute><CNFOrders /></ProtectedRoute>} />
          <Route path="/b2b-applications" element={<ProtectedRoute><B2BApplications /></ProtectedRoute>} />
          <Route path="/cnf-leads" element={<ProtectedRoute><CNFLeads /></ProtectedRoute>} />
          <Route path="/prescriptions" element={<ProtectedRoute><Prescriptions /></ProtectedRoute>} />
          <Route path="/returns" element={<ProtectedRoute><Returns /></ProtectedRoute>} />
          <Route path="/customers" element={<ProtectedRoute><Customers /></ProtectedRoute>} />
          <Route path="/coupons" element={<ProtectedRoute><Coupons /></ProtectedRoute>} />
          <Route path="/marketing" element={<ProtectedRoute><Marketing /></ProtectedRoute>} />
          <Route path="/reports" element={<ProtectedRoute><Reports /></ProtectedRoute>} />
          <Route path="/cms" element={<ProtectedRoute><CMS /></ProtectedRoute>} />
          <Route path="/medicines" element={<ProtectedRoute><Medicines /></ProtectedRoute>} />
          <Route path="/current-stock" element={<ProtectedRoute><CurrentStock /></ProtectedRoute>} />
          <Route path="/adjustments" element={<ProtectedRoute><Adjustments /></ProtectedRoute>} />
          <Route path="/grns" element={<ProtectedRoute><Grns /></ProtectedRoute>} />
          <Route path="/vendor-ledger" element={<ProtectedRoute><VendorLedger /></ProtectedRoute>} />
          <Route path="/stock-transfer" element={<ProtectedRoute><StockTransfer /></ProtectedRoute>} />
          <Route path="/stock-reports" element={<ProtectedRoute><StockReports /></ProtectedRoute>} />
          <Route path="/reorder/:token" element={<PublicReorder />} />
          <Route path="/reorder" element={<ProtectedRoute><ReorderLevel /></ProtectedRoute>} />
          <Route path="/racks" element={<ProtectedRoute><Racks /></ProtectedRoute>} />
          <Route path="/vendors" element={<ProtectedRoute><Vendors /></ProtectedRoute>} />
          <Route path="/batches" element={<ProtectedRoute><Batches /></ProtectedRoute>} />
          <Route path="/users" element={<ProtectedRoute><Users /></ProtectedRoute>} />
          <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
          <Route path="/stock-verification" element={<ProtectedRoute><StockVerification /></ProtectedRoute>} />
          <Route path="/stock-verification/scan/:sessionId" element={<ProtectedRoute><StripScan /></ProtectedRoute>} />
        </Routes>
        </StockOnlyGuard>
      </AuthProvider>
    </BrowserRouter>
  );
}
