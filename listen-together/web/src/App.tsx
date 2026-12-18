import { BrowserRouter, Outlet, Route, Routes } from 'react-router-dom';
import { Masthead } from './components/Masthead';
import { Home } from './pages/Home';
import { Share } from './pages/Share';
import { Room } from './pages/Room';

function Layout() {
  return (
    <>
      <Masthead />
      <main>
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container footer-inner">
          <span>Liner Notes</span>
          <span>Untuk dua orang dan satu lagu.</span>
        </div>
      </footer>
    </>
  );
}

function NotFound() {
  return (
    <div className="container page">
      <p className="eyebrow">404</p>
      <h1 className="hero-title small">Halaman ini tidak ada.</h1>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="s/:id" element={<Share />} />
          <Route path="r/:code" element={<Room />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
