import React, { Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { BusinessProfilePage } from '@/routes/BusinessProfile';
import { LandingPage } from '@/routes/Landing';
import { NotFound } from '@/routes/NotFound';
import { PrivacyPage } from '@/routes/Privacy';
import { ReportPage } from '@/routes/Report';
import { StandaloneQRPage } from '@/routes/StandaloneQR';

// Lazy-load private admin console so public profile visits never download admin/chart bundles
const AdminRoutes = React.lazy(() => import('@/admin/AdminRoutes'));

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/b/:uuid" element={<BusinessProfilePage />} />
          <Route path="/qr" element={<StandaloneQRPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/report" element={<ReportPage />} />
          <Route
            path="/admin/*"
            element={
              <Suspense
                fallback={
                  <div className="min-h-screen bg-white flex items-center justify-center text-sm text-slate-500">
                    Loading Loom Admin...
                  </div>
                }
              >
                <AdminRoutes />
              </Suspense>
            }
          />
          <Route path="/404" element={<NotFound />} />
          <Route path="*" element={<Navigate to="/404" replace />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
