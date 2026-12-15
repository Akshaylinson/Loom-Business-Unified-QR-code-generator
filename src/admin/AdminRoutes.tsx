import { Route, Routes } from 'react-router-dom';
import { NfcStudio } from './NfcStudio';
import { AdminAnalyticsPage } from './Analytics';
import { AdminBusinessEditorPage } from './BusinessEditor';
import { AdminBusinessListPage } from './BusinessList';
import { AdminProvider } from './AdminContext';
import { AdminLayout } from './AdminLayout';
import { AdminLoginPage } from './Login';
import { AdminOverviewPage } from './Overview';
import { AdminPublishQueuePage } from './PublishQueue';
import { AdminQRGeneratorPage } from './QRGenerator';
import { AdminSettingsPage } from './Settings';

export default function AdminRoutes() {
  return (
    <AdminProvider>
      <Routes>
        <Route path="login" element={<AdminLoginPage />} />
        <Route element={<AdminLayout />}>
          <Route index element={<AdminOverviewPage />} />
          <Route path="businesses" element={<AdminBusinessListPage />} />
          <Route path="businesses/new" element={<AdminBusinessEditorPage />} />
          <Route path="businesses/:id" element={<AdminBusinessEditorPage />} />
          <Route path="publish" element={<AdminPublishQueuePage />} />
          <Route path="qr" element={<AdminQRGeneratorPage />} />
          <Route path="qr/:id" element={<AdminQRGeneratorPage />} />
          <Route path="nfc" element={<NfcStudio />} />
          <Route path="analytics" element={<AdminAnalyticsPage />} />
          <Route path="settings" element={<AdminSettingsPage />} />
        </Route>
      </Routes>
    </AdminProvider>
  );
}
