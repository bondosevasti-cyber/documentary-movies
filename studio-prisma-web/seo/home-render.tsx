import {renderToString} from 'react-dom/server';
import CatalogApp, {type InitialCatalog} from '../src/CatalogApp';
export {mapCatalogRows} from '../src/data/catalog';
export function renderHome(initialCatalog: InitialCatalog) {
  return renderToString(<CatalogApp initialCatalog={initialCatalog} />);
}
