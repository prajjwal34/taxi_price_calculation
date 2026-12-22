export interface UserProfile {
  id: string;
  email: string;
  display_name: string | null;
  created_at: string | null;
}

export interface FareBreakdown {
  base_fare: number;
  distance_cost: number;
  duration_cost: number;
  formula_estimate: number;
  difference_from_model: number;
}

export interface PredictionRecord {
  id: string;
  created_at: string;
  predicted_price: number;
  model_type: string;
  imputed_fields: string[];
  trip_distance_km: number;
  time_of_day: string;
  day_of_week: string;
  passenger_count: number;
  traffic_conditions: string;
  weather: string;
  base_fare: number;
  per_km_rate: number;
  per_minute_rate: number;
  trip_duration_minutes: number;
  fare_breakdown: FareBreakdown;
}

export interface PredictionInput {
  Trip_Distance_km: number | null;
  Passenger_Count: number | null;
  Base_Fare: number | null;
  Per_Km_Rate: number | null;
  Per_Minute_Rate: number | null;
  Trip_Duration_Minutes: number | null;
  Time_of_Day: string | null;
  Day_of_Week: string | null;
  Traffic_Conditions: string | null;
  Weather: string | null;
}

export interface FeatureImportance {
  feature: string;
  importance: number;
}

export interface ModelInfo {
  model_path: string;
  model_type: string;
  target_column: string;
  is_regressor_verified: boolean;
  target_excluded_from_features: boolean;
  model_params: Record<string, string | number>;
  feature_count: number;
  feature_order: string[];
  feature_importances: FeatureImportance[];
  numeric_defaults: Record<string, number>;
  categorical_defaults: Record<string, string>;
  options: {
    Time_of_Day: string[];
    Day_of_Week: string[];
    Traffic_Conditions: string[];
    Weather: string[];
  };
  pipeline_steps: string[];
}

export interface AnalyticsGroup {
  label: string;
  count: number;
  average_price: number;
}

export interface AnalyticsResponse {
  summary: {
    total_predictions: number;
    average_price: number | null;
    min_price: number | null;
    max_price: number | null;
    total_distance_km: number;
    average_distance_km: number | null;
    average_duration_minutes: number | null;
  };
  recent_trend: Array<{
    id: string;
    created_at: string;
    predicted_price: number;
    formula_estimate: number;
    trip_distance_km: number;
  }>;
  by_time_of_day: AnalyticsGroup[];
  by_traffic: AnalyticsGroup[];
  by_weather: AnalyticsGroup[];
  by_day_of_week: AnalyticsGroup[];
  model_feature_importances: FeatureImportance[];
  model_type: string | null;
  model_params: Record<string, string | number>;
}

export interface HealthResponse {
  status: string;
  model_loaded: boolean;
  model_type: string | null;
  model_error: string | null;
  supabase_configured: boolean;
}
