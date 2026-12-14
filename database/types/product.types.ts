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

export interface ProductDetailsRecord {
  id: string;
  name: string;
  description: string | null;
  price: string;
  stock: bigint | null;
  is_rental: number;
  is_location_offer: number;
  co2_rating: string | null;
  brand_name: string;
  category_name: string;
  image_file_name: string | null;
  by_name: string | null;
  by_url: string | null;
  source_name: string | null;
  source_url: string | null;
}

export interface ProductSpecificationRecord {
  spec_name: string;
  spec_value: string;
  spec_unit: string | null;
}
