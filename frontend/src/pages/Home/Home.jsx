import Navbar from '../../components/Navbar/Navbar.jsx';
import Footer from '../../components/Footer/Footer.jsx';
import Hero from './sections/Hero.jsx';
import Features from './sections/Features.jsx';
import FeaturedDishes from './sections/FeaturedDishes.jsx';
import LuxuryDining from './sections/LuxuryDining.jsx';
import Story from './sections/Story.jsx';
import Gallery from './sections/Gallery.jsx';
import ContactCTA from './sections/ContactCTA.jsx';
import './Home.css';

export default function Home(){return <><Navbar/><main><Hero/><Features/><FeaturedDishes/><LuxuryDining/><Story/><Gallery/><ContactCTA/></main><Footer/></>}
