import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import FoodCard from '../../../components/FoodCard/FoodCard.jsx';
import { fetchMenu } from '../../../services/api.js';

export default function FeaturedDishes() {
  const [dishes, setDishes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetchMenu()
      .then((items) => {
        if (active) setDishes(items);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Could not load featured dishes.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="home-section">
      <div className="home-container">
        <div className="section-head-row">
          <div><div className="eyebrow">Our menu</div><h2>Delicious In Spice Haven</h2></div>
          <Link to="/menu" className="text-link">View Menu →</Link>
        </div>
        {loading ? <p>Loading menu...</p> : error ? <p role="alert">{error}</p> : dishes.length === 0 ? (
          <p>No dishes are available yet.</p>
        ) : <div className="dish-grid">{dishes.map((dish) => <FoodCard item={dish} key={dish.id} />)}</div>}
      </div>
    </section>
  );
}
