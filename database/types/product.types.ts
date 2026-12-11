export interface ProductCount {
  product_count: bigint;
}

export interface InvalidProductName {
  id: string;
  name: string;
  name_length: number;
}

export interface InvalidProductDescription {
  id: string;
  name: string;
  description_length: number;
}

export interface InvalidProductFlags {
  id: string;
  name: string;
  is_location_offer: number;
  is_rental: number;
}

export interface ProductWithoutImage {
  id: string;
  name: string;
  product_image_id: null;
}
