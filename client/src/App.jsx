import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext.jsx';
import ProtectedRoute from './auth/ProtectedRoute.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Signup from './pages/Signup.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import AddEvent from './pages/AddEvent.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import Maintenance from './pages/Maintenance.jsx';
import PartsSpecs from './pages/PartsSpecs.jsx';
import Documents from './pages/Documents.jsx';
import Ask from './pages/Ask.jsx';
import BikeList from './pages/BikeList.jsx';
import NewBike from './pages/NewBike.jsx';
import EditBike from './pages/EditBike.jsx';
import ServiceHistory from './pages/ServiceHistory.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Public */}
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />

          {/* Logged in only: without a token these go to /login. */}
          <Route element={<ProtectedRoute />}>
            <Route path="/bikes" element={<BikeList />} />
            <Route path="/bikes/new" element={<NewBike />} />
            <Route path="/bikes/:id/edit" element={<EditBike />} />
            <Route path="/bikes/:id/history" element={<ServiceHistory />} />
            <Route path="/maintenance" element={<Maintenance />} />
            {/* The old Tasks page became Maintenance records. */}
            <Route path="/tasks" element={<Navigate to="/maintenance" replace />} />
            <Route path="/documents" element={<Documents />} />
            <Route path="/documents/:id" element={<Documents />} />
            <Route path="/parts" element={<PartsSpecs />} />
            <Route path="/ask" element={<Ask />} />
            <Route path="/events/new" element={<AddEvent />} />
            {/* The old Items page became Parts & specs. */}
            <Route path="/items" element={<Navigate to="/parts" replace />} />
          </Route>

          <Route path="*" element={<Navigate to="/bikes" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
