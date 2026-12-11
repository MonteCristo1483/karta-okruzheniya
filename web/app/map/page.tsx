import Map from "../map";
import { MapErrorBoundary } from "../map-error-boundary";

// 3D-карта переехала с главной на /map/: терминал стал стартовой страницей,
// карта открывается кнопкой «3D-КАРТА» в его шапке.
export default function Page() {
  return (
    <MapErrorBoundary>
      <Map />
    </MapErrorBoundary>
  );
}
