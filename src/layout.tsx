import type { Child } from "hono/jsx";

export const Layout = ({ title, children }: { title: string; children?: Child }) => (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{title}</title>
    </head>
    <body>
      <header>
        <a href="/">Tracker</a>
      </header>
      <main>{children}</main>
    </body>
  </html>
);
