import React, {Suspense,lazy} from 'react';
import {CapabilitiesProvider} from './context/CapabilitiesContext';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { initGA, logPageView } from './services/analytics';
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

// Components
import Navbar from './components/Navbar';
import ServiceNotice from './components/ServiceNotice';
import Footer from './components/Footer';
import ProtectedRoute from './components/ProtectedRoute';
import ErrorBoundary from './components/ErrorBoundary';
import CookieConsent from './components/CookieConsent';
import ScrollToTop from './components/ScrollToTop';
import LoadingPage from './components/LoadingPage';

import AdBanner from './components/AdBanner';

// Pages
import Home from './pages/HomeModern';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Dashboard from './pages/Dashboard';
import Pricing from './pages/Pricing';
import Success from './pages/Success';
import MyFiles from './pages/MyFiles';
import Settings from './pages/Settings';

// Tool Pages

// Legal Pages
import AboutUs from './pages/AboutUs';
import Contact from './pages/Contact';
import PrivacyPolicy from './pages/PrivacyPolicy';
import TermsOfService from './pages/TermsOfService';
import CookiePolicy from './pages/CookiePolicy';
import NotFound from './pages/NotFound';

const PdfToWord = lazy(() => import('./pages/tools/PdfToWord'));
const PdfToExcel = lazy(() => import('./pages/tools/PdfToExcel'));
const PdfToJpg = lazy(() => import('./pages/tools/PdfToJpg'));
const WordToPdf = lazy(() => import('./pages/tools/WordToPdf'));
const ExcelToPdf = lazy(() => import('./pages/tools/ExcelToPdf'));
const JpgToPdf = lazy(() => import('./pages/tools/JpgToPdf'));
const CompressPdf = lazy(() => import('./pages/tools/CompressPdf'));
const MergePdf = lazy(() => import('./pages/tools/MergePdf'));
const SplitPdf = lazy(() => import('./pages/tools/SplitPdf'));
const EditPdf = lazy(() => import('./pages/tools/EditPdf'));
const ProtectPdf = lazy(() => import('./pages/tools/ProtectPdf'));
const WatermarkPdf = lazy(() => import('./pages/tools/WatermarkPdf'));
const UnlockPdf = lazy(() => import('./pages/tools/UnlockPdf'));

const AnalyticsTracker = () => {
  const location = useLocation();

  useEffect(() => {
    logPageView(location.pathname + location.search);
  }, [location]);

  return null;
};

function App() {
  const [showLoading, setShowLoading] = React.useState(true);

  React.useEffect(() => {
    // Initialize GA4
    initGA();


  }, []);

  return (
    <ErrorBoundary>
      {showLoading && <LoadingPage onComplete={() => setShowLoading(false)} />}
      <div inert={showLoading ? '' : undefined} aria-hidden={showLoading ? true : undefined}>
      <CapabilitiesProvider><AuthProvider>
        <ThemeProvider>
          <Router>
            <AnalyticsTracker />

            <ScrollToTop />
            <div className="flex flex-col min-h-screen">
              <a href="#main-content" className="skip-link">Skip to content</a>
              <Navbar />
              <ServiceNotice />
              <main id="main-content" tabIndex={-1} className="flex-grow outline-none">
                <Suspense fallback={<div role="status" className="p-8 text-center">Loading tool...</div>}><Routes>
                  {/* Public Routes */}
                  <Route path="/" element={<Home />} />
                  <Route path="/login" element={<Login />} />
                  <Route path="/register" element={<Register />} />
                  <Route path="/forgot-password" element={<ForgotPassword />} />
                  <Route path="/reset-password" element={<ResetPassword />} />
                  <Route path="/pricing" element={<Pricing />} />
                  <Route path="/success" element={<Success />} />

                  {/* Tool Routes (Public) */}
                  <Route path="/pdf-to-word" element={<PdfToWord />} />
                  <Route path="/pdf-to-excel" element={<PdfToExcel />} />
                  <Route path="/pdf-to-jpg" element={<PdfToJpg />} />
                  <Route path="/word-to-pdf" element={<WordToPdf />} />
                  <Route path="/excel-to-pdf" element={<ExcelToPdf />} />
                  <Route path="/jpg-to-pdf" element={<JpgToPdf />} />
                  <Route path="/compress-pdf" element={<CompressPdf />} />
                  <Route path="/merge-pdf" element={<MergePdf />} />
                  <Route path="/split-pdf" element={<SplitPdf />} />
                  <Route path="/edit-pdf" element={<EditPdf />} />
                  <Route path="/protect-pdf" element={<ProtectPdf />} />
                  <Route path="/watermark-pdf" element={<WatermarkPdf />} />
                  <Route path="/unlock-pdf" element={<UnlockPdf />} />

                  {/* Protected Routes */}
                  <Route
                    path="/dashboard"
                    element={
                      <ProtectedRoute>
                        <Dashboard />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/my-files"
                    element={
                      <ProtectedRoute>
                        <MyFiles />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/settings"
                    element={
                      <ProtectedRoute>
                        <Settings />
                      </ProtectedRoute>
                    }
                  />

                  {/* Legal Pages */}
                  <Route path="/about-us" element={<AboutUs />} />
                  <Route path="/contact" element={<Contact />} />
                  <Route path="/privacy-policy" element={<PrivacyPolicy />} />
                  <Route path="/terms-of-service" element={<TermsOfService />} />
                  <Route path="/cookie-policy" element={<CookiePolicy />} />

                  {/* 404 Catch-All Route */}
                  <Route path="*" element={<NotFound />} />
                </Routes></Suspense>
              </main>
              <AdBanner style={{maxWidth:1200,margin:'0 auto',width:'100%'}} />
              <Footer />

              {/* Cookie Consent Banner */}
              <CookieConsent />
            </div>
            <ToastContainer
              position="top-right"
              autoClose={5000}
              hideProgressBar={false}
              newestOnTop={false}
              closeOnClick
              rtl={false}
              pauseOnFocusLoss
              draggable
              pauseOnHover
            />
          </Router>
        </ThemeProvider>
      </AuthProvider></CapabilitiesProvider>
      </div>
    </ErrorBoundary>
  );
}

export default App;
