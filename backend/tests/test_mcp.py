from unittest.mock import MagicMock, patch

from src.app import (
    find_nearby_warehouses,
    get_clearance_deals,
    search_warehouse_products,
)


@patch("requests.post")
def test_search_warehouse_products(mock_post: MagicMock):
    costco_response = {
        "items": [
            {
                "itemDescription": "MANGOS",
                "itemSign": "MANGOS 6 COUNT",
                "itemNumber": "1018249",
                "sellPrice": "8.99",
                "inventoryStatus": "in stock",
                "images": ["unused"],
            }
        ]
    }
    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = costco_response
    mock_post.return_value = mock_response

    result = search_warehouse_products(keyword="mango", warehouse="629")

    assert result["warehouse"] == "629"
    assert result["items"] == [
        {
            "title": "MANGOS 6 COUNT",
            "itemNumber": "1018249",
            "warehousePrice": "8.99",
            "originalWarehousePrice": None,
            "warehouseAvailability": "in stock",
            "category": None,
        }
    ]
    payload = mock_post.call_args.kwargs["json"]
    assert payload["searchTerm"] == "mango"
    assert payload["selectedWarehouse"] == "629"
    assert payload["sortField"] == "lastWeek"
    assert payload["sortDirection"] == "desc"


@patch("requests.post")
def test_get_clearance_deals(mock_post: MagicMock):
    product = {
        "id": "4000360941",
        "product": {"title": "Shirt", "variants": [{"id": "123"}]},
        "variantRollupValues": {
            "inventory(847, price)": [6.97],
            "inventory(629-wh, price)": [9.99],
            "inventory(439-wh, price)": [5.97],
            "inventory(439-wh, attributes.availability)": ["LOW_STOCK"],
        },
    }
    costco_response = {"searchResult": {"results": [product, {"id": "2"}]}}
    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = costco_response
    mock_post.return_value = mock_response

    result = get_clearance_deals(warehouse="439", offset=10)

    assert result["warehouse"] == "439"
    assert result["offset"] == 10
    deal, missing = result["items"]
    assert deal["title"] == "Shirt"
    assert deal["itemNumbers"] == ["123"]
    assert deal["onlinePrice"] == 6.97
    assert deal["warehousePrice"] == 5.97
    assert deal["warehouseAvailability"] == "LOW_STOCK"
    assert "variantRollupValues" not in deal
    assert missing["warehousePrice"] is None
    payload = mock_post.call_args.kwargs["json"]
    assert payload["warehouseId"] == "439-wh"
    assert payload["query"] == "whilesupplieslast"
    assert payload["offset"] == 10
    assert payload["pageSize"] == 10


@patch("requests.get")
def test_find_nearby_warehouses(mock_get: MagicMock):
    bing_response = {
        "resourceSets": [{"resources": [{"point": {"coordinates": [39.73, -104.91]}}]}]
    }
    costco_response = {"salesLocations": [{"salesLocationId": "439"}]}
    mock_response_1 = MagicMock()
    mock_response_1.status_code = 200
    mock_response_1.json.return_value = bing_response
    mock_response_2 = MagicMock()
    mock_response_2.status_code = 200
    mock_response_2.json.return_value = costco_response
    mock_get.side_effect = [mock_response_1, mock_response_2]

    result = find_nearby_warehouses(location="80220")

    assert result == costco_response
    assert mock_get.call_args_list[0].kwargs["params"]["q"] == "80220"
    assert mock_get.call_args.kwargs["params"] == {
        "latitude": 39.73,
        "longitude": -104.91,
        "limit": 10,
    }
