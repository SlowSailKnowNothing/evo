use security_framework::passwords::{
    delete_generic_password, get_generic_password, set_generic_password,
};

const SERVICE_PREFIX: &str = "evo";

fn service_name(provider: &str) -> String {
    format!("{SERVICE_PREFIX}.{provider}")
}

pub fn store_api_key(provider: &str, key: &str) -> Result<(), String> {
    let service = service_name(provider);
    // Delete existing first (ignore errors)
    let _ = delete_generic_password(&service, provider);
    set_generic_password(&service, provider, key.as_bytes()).map_err(|e| e.to_string())
}

pub fn get_api_key(provider: &str) -> Result<Option<String>, String> {
    let service = service_name(provider);
    match get_generic_password(&service, provider) {
        Ok(bytes) => {
            let key = String::from_utf8(bytes.to_vec()).map_err(|e| e.to_string())?;
            Ok(Some(key))
        }
        Err(_) => Ok(None),
    }
}

pub fn delete_api_key(provider: &str) -> Result<(), String> {
    let service = service_name(provider);
    delete_generic_password(&service, provider).map_err(|e| e.to_string())
}

pub fn has_api_key(provider: &str) -> bool {
    get_api_key(provider)
        .map(|k| k.is_some())
        .unwrap_or(false)
}
