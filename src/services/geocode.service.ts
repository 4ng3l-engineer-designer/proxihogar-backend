// src/services/geocode.service.ts
import { HttpError } from "../utils/errors";

export interface ReverseGeocodeResult {
  direccion: string;
  calle: string | null;
  numero: string | null;
  urbanizacion: string | null;
  distrito: string | null;
  provincia: string | null;
  departamento: string | null;
  codigoPostal: string | null;
  coordenadas: {
    lat: number;
    lng: number;
  };
}

interface GoogleAddressComponent {
  long_name: string;
  short_name: string;
  types: string[];
}

interface GoogleGeocodeResultItem {
  formatted_address: string;
  address_components?: GoogleAddressComponent[];
  types?: string[];
}

interface GoogleGeocodeApiResponse {
  status: string;
  results?: GoogleGeocodeResultItem[];
  error_message?: string;
}

export class GeocodeService {
  async reverseGeocode(lat: number, lng: number): Promise<ReverseGeocodeResult> {
    const apiKey = process.env.GOOGLE_GEOCODING_API_KEY?.trim();
    if (!apiKey) {
      throw new HttpError(500, "Servicio de geocodificación no configurado");
    }

    const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(
      `${lat},${lng}`
    )}&language=es&key=${encodeURIComponent(apiKey)}`;

    let data: GoogleGeocodeApiResponse;
    try {
      const response = await fetch(url, {
        method: "GET",
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      data = (await response.json()) as GoogleGeocodeApiResponse;
    } catch {
      throw new HttpError(502, "Error al consultar servicio de geocodificación");
    }

    if (data.status === "ZERO_RESULTS" || !Array.isArray(data.results) || data.results.length === 0) {
      throw new HttpError(404, "No se encontró dirección para las coordenadas proporcionadas");
    }

    if (data.status !== "OK") {
      throw new HttpError(502, "Error al consultar servicio de geocodificación");
    }

    const PLUS_CODE = /^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}\b/i;
    const sinPlus = (r: GoogleGeocodeResultItem) =>
      !r.types?.includes("plus_code") && !PLUS_CODE.test(r.formatted_address ?? "");

    const primary =
      data.results.find(
        (r) =>
          sinPlus(r) &&
          (r.types?.includes("street_address") ||
            r.types?.includes("premise") ||
            r.types?.includes("route"))
      ) ??
      data.results.find(sinPlus) ??
      data.results[0];

    const findComponent = (type: string): string | null => {
      const primaryMatch = primary.address_components?.find((c) => c.types.includes(type));
      if (primaryMatch?.long_name) {
        return primaryMatch.long_name;
      }
      for (const item of data.results!) {
        const match = item.address_components?.find((c) => c.types.includes(type));
        if (match?.long_name) {
          return match.long_name;
        }
      }
      return null;
    };

    return {
      direccion: primary.formatted_address,
      calle: findComponent("route"),
      numero: findComponent("street_number"),
      urbanizacion:
        findComponent("neighborhood") ??
        findComponent("sublocality_level_1") ??
        findComponent("sublocality"),
      distrito: findComponent("locality"),
      provincia: findComponent("administrative_area_level_2"),
      departamento: findComponent("administrative_area_level_1"),
      codigoPostal: findComponent("postal_code"),
      coordenadas: {
        lat,
        lng,
      },
    };
  }
}

