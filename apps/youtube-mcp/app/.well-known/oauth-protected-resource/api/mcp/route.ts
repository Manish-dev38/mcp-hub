// Some clients discover protected-resource metadata at the path-derived
// location before following the WWW-Authenticate challenge. Serve the same
// document there as at the root well-known path.
export { GET, OPTIONS } from '../../route';
