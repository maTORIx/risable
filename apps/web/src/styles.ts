import { glob, setup } from "goober";
import { h } from "preact";

setup(h);

glob`
  :root {
    color-scheme: light;
    font-family: "IBM Plex Sans", "Noto Sans JP", sans-serif;
    background: radial-gradient(circle at top, #fff7e8 0%, #f3f0ff 40%, #eef8ff 100%);
    color: #111827;
  }

  * {
    box-sizing: border-box;
  }

  body {
    margin: 0;
    min-height: 100vh;
  }
`;
