/** Forwards to Mya's Google review form. The review text links here because
 *  texts may only link to her own site.
 *
 *  A page and not a redirect in next.config.js: the catch-all route in
 *  vercel.json makes Vercel skip those. */
export function getServerSideProps() {
  return { redirect: { destination: "https://g.page/r/CXG5wRVdfT4zEBM/review", permanent: false } };
}

export default function Review() {
  return null;
}
