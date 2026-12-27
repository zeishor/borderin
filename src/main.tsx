import { render } from 'preact';
import { App } from './App';
import { initStore } from './store';
import { pornesteSincron } from './sincron';
import { aplicaTema } from './tema';
import './styles.css';

aplicaTema();

initStore().then(() => {
  pornesteSincron();
  render(<App />, document.getElementById('app')!);
});
