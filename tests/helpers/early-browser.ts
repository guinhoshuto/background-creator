// Loaded with --import before a real script by tests/render-exit.test.ts: a browser already open in the script's own
// tree when it takes the render slot, for the releases that come before anything is rendered.
import {leaveBrowserOpen} from './fake-browser';

leaveBrowserOpen();
