import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { FaShoppingCart, FaUserCircle } from 'react-icons/fa';
import { useCart } from '../../context/CartContext.jsx';
import { useCustomerAuth } from '../../context/CustomerAuthContext.jsx';
import './Navbar.css';

export default function Navbar() {
  const { cartCount } = useCart();
  const { customer, isCustomerLoggedIn, logoutCustomer } = useCustomerAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  const links = [
    ['/menu', 'Menu'],
    ['/about', 'About'],
    ['/reservation', 'Reservation'],
    ['/contact', 'Contact'],
  ];
  const firstName = customer?.fullName ? customer.fullName.split(' ')[0] : '';

  return (
    <header className="site-nav">
      <Link to="/" className="site-logo" aria-label="Spice Haven home page">
        <img src="/spice-haven-logo.png" alt="Spice Haven logo" className="site-logo-image" />
      </Link>
      <nav className="site-nav-links">
        {links.map(([to, label]) => (
          <NavLink key={to} to={to} className={({isActive}) => isActive ? 'active' : ''}>{label}</NavLink>
        ))}
      </nav>
      <div className="nav-actions">
        <Link to="/cart" className="nav-cart" aria-label="Open cart">
          <FaShoppingCart />
          <span className="nav-cart-label">Cart</span>
          <span className="nav-cart-count">({cartCount})</span>
        </Link>
        <Link to="/delivery" className="nav-delivery">Delivery Boy</Link>
        {isCustomerLoggedIn ? (
          <div className="nav-user-wrap">
            <button type="button" className="nav-user" onClick={() => setMenuOpen((v) => !v)}>
              <FaUserCircle /> Hi, {firstName || 'Guest'}
            </button>
            {menuOpen && (
              <div className="nav-user-menu">
                <button type="button" onClick={() => { setMenuOpen(false); navigate('/my-dashboard'); }}>My Dashboard</button>
                <button type="button" onClick={() => { setMenuOpen(false); logoutCustomer(); navigate('/'); }}>Logout</button>
              </div>
            )}
          </div>
        ) : null}
        <Link to="/reservation" className="nav-book">Book Table</Link>
      </div>
    </header>
  );
}
