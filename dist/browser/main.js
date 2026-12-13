import { View } from './view.js';
import { Tabs } from './tabs.js';
new View();
new Tabs();
setTimeout(() => document.querySelector('.initialize')?.classList.remove('initialize'), 1000);
