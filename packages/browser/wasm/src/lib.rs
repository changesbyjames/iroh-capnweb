use std::str::FromStr;

use iroh::{
    Endpoint, EndpointAddr, RelayMode, RelayUrl, SecretKey,
    endpoint::{Connection, RecvStream, SendStream, presets},
};
use iroh_tickets::endpoint::EndpointTicket;
use tokio::sync::{Mutex, OnceCell};
use wasm_bindgen::{JsError, prelude::wasm_bindgen};

const ALPN: &[u8] = b"capnweb/iroh/1";
const HEADER_SIZE: usize = 4;
const MAX_MESSAGE_SIZE: usize = 32 * 1024 * 1024;

#[wasm_bindgen(start)]
fn start() {
    console_error_panic_hook::set_once();
}

#[wasm_bindgen]
pub struct CapnWebAddress(EndpointAddr);

#[wasm_bindgen(js_name = getAddressFromString)]
pub fn get_address_from_string(ticket: String) -> Result<CapnWebAddress, JsError> {
    let ticket = EndpointTicket::from_str(&ticket).map_err(to_js_error)?;
    Ok(CapnWebAddress(ticket.endpoint_addr().clone()))
}

#[wasm_bindgen]
pub struct CapnWebEndpoint(Endpoint);

#[wasm_bindgen(js_name = createEndpoint)]
pub async fn create_endpoint(
    relay_mode: String,
    relay_urls: Vec<String>,
    secret_key: Option<Vec<u8>>,
) -> Result<CapnWebEndpoint, JsError> {
    let mut builder = Endpoint::builder(presets::N0).alpns(vec![ALPN.to_vec()]);

    builder = match relay_mode.as_str() {
        "default" => builder,
        "staging" => builder.relay_mode(RelayMode::Staging),
        "custom" => {
            if relay_urls.is_empty() {
                return Err(JsError::new("A custom relay list cannot be empty"));
            }
            let relays = relay_urls
                .into_iter()
                .map(|url| RelayUrl::from_str(&url).map_err(to_js_error))
                .collect::<Result<Vec<_>, _>>()?;
            builder.relay_mode(RelayMode::custom(relays))
        }
        _ => return Err(JsError::new("Unknown relay mode")),
    };

    if let Some(secret_key) = secret_key {
        let bytes: [u8; 32] = secret_key
            .try_into()
            .map_err(|_| JsError::new("secretKey must contain exactly 32 bytes"))?;
        builder = builder.secret_key(SecretKey::from_bytes(&bytes));
    }

    Ok(CapnWebEndpoint(builder.bind().await.map_err(to_js_error)?))
}

#[wasm_bindgen]
impl CapnWebEndpoint {
    pub async fn connect(&self, address: &CapnWebAddress) -> Result<CapnWebConnection, JsError> {
        let connection = self
            .0
            .connect(address.0.clone(), ALPN)
            .await
            .map_err(to_js_error)?;
        Ok(CapnWebConnection::new(connection, true))
    }

    pub async fn accept(&self) -> Result<CapnWebConnection, JsError> {
        let incoming = self
            .0
            .accept()
            .await
            .ok_or_else(|| JsError::new("Endpoint is closed"))?;
        let connection = incoming.await.map_err(to_js_error)?;
        Ok(CapnWebConnection::new(connection, false))
    }

    pub async fn ticket(&self) -> Result<String, JsError> {
        self.0.online().await;
        Ok(EndpointTicket::new(self.0.addr()).to_string())
    }

    pub async fn close(&self) {
        self.0.close().await;
    }
}

struct Streams {
    send: Mutex<SendStream>,
    recv: Mutex<RecvStream>,
}

#[wasm_bindgen]
pub struct CapnWebConnection {
    connection: Connection,
    opens_stream: bool,
    streams: OnceCell<Streams>,
}

impl CapnWebConnection {
    fn new(connection: Connection, opens_stream: bool) -> Self {
        Self {
            connection,
            opens_stream,
            streams: OnceCell::new(),
        }
    }

    async fn streams(&self) -> Result<&Streams, JsError> {
        self.streams
            .get_or_try_init(|| async {
                let (send, recv) = if self.opens_stream {
                    self.connection.open_bi().await.map_err(to_js_error)?
                } else {
                    self.connection.accept_bi().await.map_err(to_js_error)?
                };
                Ok(Streams {
                    send: Mutex::new(send),
                    recv: Mutex::new(recv),
                })
            })
            .await
    }
}

#[wasm_bindgen]
impl CapnWebConnection {
    pub async fn send(&self, message: String) -> Result<(), JsError> {
        let payload = message.as_bytes();
        if payload.len() > MAX_MESSAGE_SIZE {
            return Err(JsError::new("Cap'n Web message exceeds 33554432 bytes"));
        }

        let mut frame = Vec::with_capacity(HEADER_SIZE + payload.len());
        frame.extend_from_slice(&(payload.len() as u32).to_be_bytes());
        frame.extend_from_slice(payload);

        self.streams()
            .await?
            .send
            .lock()
            .await
            .write_all(&frame)
            .await
            .map_err(to_js_error)
    }

    pub async fn receive(&self) -> Result<String, JsError> {
        let streams = self.streams().await?;
        let mut recv = streams.recv.lock().await;
        let mut header = [0_u8; HEADER_SIZE];
        recv.read_exact(&mut header).await.map_err(to_js_error)?;
        let length = u32::from_be_bytes(header) as usize;

        if length > MAX_MESSAGE_SIZE {
            return Err(JsError::new("Cap'n Web message exceeds 33554432 bytes"));
        }

        let mut payload = vec![0_u8; length];
        recv.read_exact(&mut payload).await.map_err(to_js_error)?;
        String::from_utf8(payload).map_err(to_js_error)
    }

    pub fn abort(&self) {
        self.connection.close(1_u32.into(), &[]);
    }

    pub async fn closed(&self) {
        self.connection.closed().await;
    }
}

fn to_js_error(error: impl std::fmt::Display) -> JsError {
    JsError::new(&error.to_string())
}
