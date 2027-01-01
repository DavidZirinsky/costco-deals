import logging
import os
import re
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from enum import Enum
from pathlib import Path
from typing import Any

import requests
import uvicorn
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from mcp.server import MCPServer
from mcp.server.transport_security import TransportSecuritySettings
from mcp.types import Icon, ToolAnnotations


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    async with mcp.session_manager.run():
        yield


app = FastAPI(lifespan=lifespan)

INSTRUCTIONS = Path(__file__).with_name("instructions.md").read_text(encoding="utf-8")
mcp = MCPServer(
    "97Cost.co",
    title="97Cost.co",
    description="Check Costco warehouse prices and availability, compare online prices, and find clearance deals.",
    version="1.0.0",
    instructions=INSTRUCTIONS,
    website_url="https://www.97cost.co/",
    icons=[
        Icon(
            src="https://www.97cost.co/favicon-32x32.png",
            mime_type="image/png",
            sizes=["32x32"],
        )
    ],
    log_level="WARNING",
    subscriptions=False,
)


CATALOG_ANNOTATIONS = ToolAnnotations(
    read_only_hint=True,
    destructive_hint=False,
    open_world_hint=False,
)


# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class SortEnum(str, Enum):
    LASTWEEK = "lastWeek"
    INVENTORYSTATUS = "inventoryStatus"
    SELLPRICE = "sellPrice"


class SortDirection(str, Enum):
    ASC = "asc"
    DESC = "desc"


@app.get("/")
def status():
    return {"status": "ok", "service": "costco-deals"}


@app.get("/gas")
def gas_prices(warehouse: str = Query(..., description="warehouse id")):
    return warehouse_gas_prices(warehouse)


@mcp.tool(annotations=CATALOG_ANNOTATIONS)
def get_gas_prices(warehouse: str) -> dict[str, Any]:
    """Get reported fuel prices per gallon by Costco warehouse ID."""
    prices = warehouse_gas_prices(warehouse)
    return {"warehouse": warehouse, "prices": prices.get(warehouse) or {}}


def warehouse_gas_prices(warehouse: str) -> dict[str, Any]:
    try:
        response = requests.get(
            "https://www.costco.com/AjaxGetGasPricesService",
            params={"warehouseid": warehouse},
            timeout=15,
        )
        response.raise_for_status()
        prices = response.json()
    except requests.HTTPError:
        raise HTTPException(
            status_code=response.status_code, detail="Gas prices unavailable"
        )
    return prices


@app.get("/specials")
def specials():
    return warehouse_specials()


@mcp.tool(annotations=CATALOG_ANNOTATIONS)
def get_warehouse_specials() -> dict[str, Any]:
    """Get featured warehouse specials, including prices, discounts, limits and dates."""
    return warehouse_specials()


def warehouse_specials() -> dict[str, Any]:
    url = "https://azure-na-cdn.contentstack.com/v3/content_types/ad_set_costco/entries/bltf8e975966ea8d14b?environment=live&include_fallback=true&include_all_depth=5&include_all=true&locale=en-us"

    headers = {
        "api_key": os.environ.get("AZURE_API_KEY"),
        "access_token": os.environ.get("AZURE_ACCESS_TOKEN"),
    }
    try:
        response = requests.get(url, headers=headers, timeout=15)
        if response.status_code >= 400:
            raise HTTPException(
                status_code=response.status_code,
                detail="Warehouse specials unavailable",
            )
        return parse_specials(response.json())
    except (requests.RequestException, ValueError, KeyError, TypeError, AttributeError):
        raise HTTPException(
            status_code=502, detail="Invalid warehouse specials response"
        )


def parse_specials(payload: dict[str, Any]) -> dict[str, Any]:
    entry = payload["entry"]
    items = []
    for card in entry["ad_content"]:
        block = card.get("ad_builder_block") or {}
        for ad in block.get("ad_builder_ref") or []:
            link = ad.get("costco_url") or {}
            images = ad.get("image") or []
            pricing = {}
            notes = []
            for part in ad.get("text_content") or []:
                if part.get("prices_and_percentages"):
                    pricing = part["prices_and_percentages"]
                note = (part.get("markdown_text") or {}).get("markdown_text")
                if note:
                    notes.append(note.strip())

            values = pricing.get("value") or []
            amount = values[0] if values else None
            numbers = [
                str(p["itemNumber"])
                for p in ad.get("product_link") or []
                if p.get("itemNumber")
            ]
            # Some coupons only mention item numbers in the campaign title.
            if not numbers:
                match = re.search(
                    r"\bItems?\s+(\d+(?:\s*,\s*\d+)*)", ad.get("title") or ""
                )
                if match:
                    numbers = re.findall(r"\d+", match.group(1))

            items.append(
                {
                    "title": link.get("title") or ad.get("image_alt_text"),
                    "itemNumbers": numbers,
                    "price": amount if pricing.get("has_off") is False else None,
                    "discount": amount if pricing.get("has_off") is True else None,
                    "priceNote": pricing.get("append_text") or None,
                    "details": notes,
                    "image": images[0].get("url") if images else None,
                    "url": link.get("url") or None,
                }
            )
    return {"title": entry.get("title"), "items": items}


@app.get("/search")
def search(
    keyword: str = Query(..., description="keyword for your search"),
    warehouse: str = Query(..., description="warehouse id"),
    sortField: SortEnum = Query(SortEnum.LASTWEEK, description="Sort field"),
    sortDirection: SortDirection = Query(
        SortDirection.DESC, description="Sort direction"
    ),
):
    response = search_items(keyword, warehouse, sortField, sortDirection)
    return JSONResponse(status_code=response.status_code, content=response.json())


@mcp.tool(annotations=CATALOG_ANNOTATIONS)
def search_warehouse_products(
    keyword: str,
    warehouse: str,
    sortField: SortEnum = SortEnum.LASTWEEK,
    sortDirection: SortDirection = SortDirection.DESC,
) -> dict[str, Any]:
    """Search for products, prices, and stock by keyword and Costco warehouse ID."""
    response = search_items(keyword, warehouse, sortField, sortDirection)
    response.raise_for_status()
    items = response.json().get("items") or []
    return {
        "warehouse": warehouse,
        "items": [
            {
                "itemNumber": item.get("itemNumber"),
                "title": item.get("itemSign") or item.get("itemDescription"),
                "warehousePrice": item.get("sellPrice"),
                "originalWarehousePrice": item.get("originalSellPrice"),
                "warehouseAvailability": item.get("inventoryStatus"),
                "category": item.get("departmentName"),
            }
            for item in items
        ],
    }


def search_items(
    keyword: str, warehouse: str, sort_field: SortEnum, sort_direction: SortDirection
) -> requests.Response:
    url = "https://gdx-api-mobileapps.costco.com/consumer-mobile/core/warehouse-mode/v1/mobile/whmodebffservice/items"

    payload = {
        "type": "com.costco.app.core.model.network.BffIOHRequest",
        "currentWarehouse": warehouse,
        "selectedWarehouse": warehouse,
        "searchTerm": str(keyword),
        "maxWhCount": "10",
        "sortField": sort_field.value,
        "sortDirection": sort_direction.value,
        "locale": "en_US",
        "relevance": 80,
        "validMember": True,
    }
    headers = {
        "User-Agent": "device/Android",
        "whmod": os.environ.get("SPECIALS_WHMOD"),
        "Cache-Control": "no-cache",
        "Content-Type": "application/json; charset=utf-8",
        "Connection": "Keep-Alive",
    }

    return requests.post(
        url,
        headers=headers,
        json=payload,
    )


@app.get("/costco")
def summarize(
    warehouse: str = Query(..., description="warehouse id"),
):
    response = clearance_items(warehouse)
    return JSONResponse(status_code=response.status_code, content=response.json())


@mcp.tool(annotations=CATALOG_ANNOTATIONS)
def get_clearance_deals(warehouse: str, offset: int = 0) -> dict[str, Any]:
    """Browse While Supplies Last deals by warehouse ID, 10 at a time starting at offset."""
    response = clearance_items(warehouse, offset=offset, page_size=10)
    response.raise_for_status()
    results = (response.json().get("searchResult") or {}).get("results") or []
    return {
        "warehouse": warehouse,
        "offset": offset,
        "items": [clearance_product(item, warehouse) for item in results],
    }


def clearance_product(item: dict[str, Any], warehouse: str) -> dict[str, Any]:
    product = item.get("product") or {}
    values = item.get("variantRollupValues") or {}
    variants = product.get("variants") or []

    def price_or_status(key: str, fallback: str = "") -> Any:
        entries = values.get(key) or values.get(fallback) or []
        return entries[0] if entries else None

    return {
        "productId": item.get("id"),
        "itemNumbers": [v["id"] for v in variants if v.get("id")],
        "title": product.get("title"),
        "url": product.get("uri"),
        "onlinePrice": price_or_status("inventory(847, price)", "price"),
        "originalOnlinePrice": price_or_status(
            "inventory(847, originalPrice)", "originalPrice"
        ),
        "warehousePrice": price_or_status(f"inventory({warehouse}-wh, price)"),
        "warehouseAvailability": price_or_status(
            f"inventory({warehouse}-wh, attributes.availability)"
        ),
    }


def clearance_items(
    warehouse: str, offset: int = 0, page_size: int = 1000
) -> requests.Response:
    url = "https://gdx-api.costco.com/catalog/search/api/v1/search"
    warehouse_id = f"{warehouse}-wh"
    payload = {
        "deliveryLocations": [
            "1252-3pl",
            "1253-3pl",
            "1321-wm",
            "1483-3pl",
            "283-wm",
            "561-wm",
            "725-wm",
            "731-wm",
            "758-wm",
            "759-wm",
            "847_0-cor",
            "847_0-cwt",
            "847_0-edi",
            "847_0-ehs",
            "847_0-membership",
            "847_0-mpt",
            "847_0-spc",
            "847_0-wm",
            "847_1-cwt",
            "847_1-edi",
            "847_bosch_1471-edi",
            "847_d-fis",
            "847_ge_den-edi",
            "847_lg_ntx-edi",
            "847_lux_us21-edi",
            "847_NA-cor",
            "847_NA-pharmacy",
            "847_NA-wm",
            "847_ss_u359-edi",
            "847_wp_r457-edi",
            "951-wm",
            "952-wm",
            "9847-wcs",
            "1665-bd",
            warehouse_id,
        ],
        "filterBy": [],
        "offset": offset,
        "pageSize": page_size,
        "personalizationEnabled": False,
        "query": "whilesupplieslast",
        "searchMode": "page",
        "orderBy": "price",
        "visitorId": os.environ.get("SPECIALS_VISITOR_ID"),
        "warehouseId": warehouse_id,
    }
    headers = {
        "User-Agent": "device/Android",
        "locale": "en-US",
        "searchResultProvider": "GRS",
        "client_id": "USBC",
        "client-identifier": os.environ.get("SPECIALS_CLIENT_IDENTIFIER"),
        "client-secret": os.environ.get("SPECIALS_CLIENT_SECRET"),
        "Cache-Control": "no-cache",
        "Content-Type": "application/json; charset=UTF-8",
        "Connection": "Keep-Alive",
    }

    return requests.post(
        url,
        headers=headers,
        json=payload,
    )


@app.get("/warehouses")
def get_warehouses(location: str = Query(..., description="City, State or Zip Code")):
    """
    Unifies geocoding and warehouse lookup.
    Takes a human-readable location and returns nearby Costco warehouses.
    """

    return find_warehouses(location)


@mcp.tool(
    annotations=ToolAnnotations(
        read_only_hint=True,
        destructive_hint=False,
        open_world_hint=True,
    ),
)
def find_nearby_warehouses(location: str) -> dict[str, Any]:
    """Find nearby Costco warehouses and their IDs by ZIP code or city and state."""
    return find_warehouses(location)


def find_warehouses(location: str) -> dict[str, Any]:
    bing_url = "https://dev.virtualearth.net/REST/v1/Locations"
    bing_params = {
        "q": location,
        "maxResults": 1,
        "key": os.environ.get("BING_SEARCH_KEY"),
    }
    headers = {
        "User-Agent": "device/Android",
        "Accept": "*/*",
        "Accept-Language": "en-US,en;q=0.9",
        "Accept-Encoding": "gzip, deflate, br, zstd",
        "Referer": "https://www.costco.com/",
        "Origin": "https://www.costco.com",
        "Connection": "keep-alive",
        "Sec-Fetch-Dest": "empty",
        "Sec-Fetch-Mode": "cors",
        "Sec-Fetch-Site": "cross-site",
        "Sec-GPC": "1",
        "Priority": "u=4",
    }

    try:
        bing_res = requests.get(
            bing_url,
            params=bing_params,
            headers=headers,
        )
        bing_res.raise_for_status()
        bing_data = bing_res.json()

        resources = bing_data.get("resourceSets", [{}])[0].get("resources", [])
        if not resources:
            raise HTTPException(status_code=404, detail="Location not found")

        lat, lon = resources[0]["point"]["coordinates"]
    except Exception as e:
        logging.error("Geolocation service error: %s", type(e).__name__)
        raise HTTPException(status_code=500, detail="Geolocation service error")

    costco_url = (
        "https://ecom-api.costco.com/core/warehouse-locator/v1/salesLocations.json"
    )
    costco_headers = {
        "User-Agent": "device/Android",
        "client-identifier": os.environ.get("SEARCH_CLIENT_IDENTIFIER"),
        "Referer": "https://www.costco.com/",
    }
    costco_params = {"latitude": lat, "longitude": lon, "limit": 10}

    try:
        costco_res = requests.get(
            costco_url,
            headers=costco_headers,
            params=costco_params,
        )
        costco_res.raise_for_status()
        return costco_res.json()
    except Exception as e:
        logging.error("Costco API error: %s", type(e).__name__)
        raise HTTPException(status_code=500, detail="Costco API error")


public_host = os.getenv("MCP_PUBLIC_HOST")
# Keep the SDK's loopback-only defaults outside the public deployment.
security = None
if public_host:
    security = TransportSecuritySettings(
        allowed_hosts=[public_host, f"{public_host}:443"],
        allowed_origins=[
            f"https://{public_host}",
            "https://chatgpt.com",
            "https://www.97cost.co",
        ],
    )

app.mount("/", mcp.streamable_http_app(transport_security=security))

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8080))
    uvicorn.run(app, host="0.0.0.0", port=port, reload=os.environ.get("DEBUG", False))
