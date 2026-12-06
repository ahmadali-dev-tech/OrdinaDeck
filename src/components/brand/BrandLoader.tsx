export function BrandLoader() {
  return (
    <div className="od-loader-screen" role="status" aria-label="Loading OrdinaDeck">
      <img
        className="od-loader-logo od-loader-light"
        src="/loaders/ordinadeck-loader.svg"
        alt="OrdinaDeck"
      />
      <img
        className="od-loader-logo od-loader-dark"
        src="/loaders/ordinadeck-loader-dark.svg"
        alt="OrdinaDeck"
      />
    </div>
  );
}
