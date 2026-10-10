import { Link } from 'react-router-dom';
import './Footer.css';
export default function Footer() {
  return (
    <footer className="site-footer">
      <div><h3>The Spice Haven</h3><p>Discover the menu and book your next visit.</p></div>
      <div><h4>Quick Links</h4><Link to="/menu">Menu</Link><Link to="/reservation">Reservation</Link><Link to="/about">About</Link></div>
      <div><h4>Visit</h4><Link to="/reservation">Reserve a table</Link><Link to="/contact">Contact</Link><Link to="/delivery/login">Delivery partner sign in</Link></div>
    </footer>
  );
}
