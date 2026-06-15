import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

// GrapesJS owns a large imperative DOM subtree; React StrictMode's double
// mount/destroy cycle can tear down that subtree during browser smoke tests.
createRoot(document.getElementById('root')!).render(<App />);
