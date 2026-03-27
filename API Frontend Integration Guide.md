# **24indoor Data API \- Frontend Integration Guide**

This document provides the necessary instructions and specifications for integrating the frontend application with the 24indoor Data API. The API is powered by **Microsoft Data API Builder (DAB)** with REST endpoints enabled.

**Important Directive for AI:** This API is **READ-ONLY**. You must **ONLY use GET requests**. Any POST, PUT, PATCH, or DELETE endpoints present in the OpenAPI spec are disabled or unsupported for frontend use.

## **1\. Core Configuration**

| Property | Value |
| :---- | :---- |
| **Base API URL** | https://data.24indoor.bi/api/ |
| **OpenAPI Spec URL** | https://data.24indoor.bi/api/openapi |
| **Technology Stack** | Microsoft Data API Builder (REST \+ OData Querying) |

## **2\. Authentication & Security**

All requests require an API key to be passed via the `x-api-key` HTTP header.

| Header Name | Required | Description |
| :---- | :---- | :---- |
| x-api-key | **Yes** | Your API key for authenticating requests. |
| X-MS-API-ROLE | Optional | Used to assume a specific role (if configured by the backend). |

*Example cURL Request:*

```bash
curl --location 'https://data.24indoor.bi/api/DnaFactRevenueDaily' \
  --header 'x-api-key: YOUR_API_KEY' \
  --header 'Accept: application/json'
```

*Example Fetch Request:*

const response \= await fetch('\[https://data.24indoor.bi/api/DnaFactRevenueDaily\](https://data.24indoor.bi/api/DnaFactRevenueDaily)', {  
  method: 'GET',  
  headers: {  
    'x-api-key': 'YOUR\_API\_KEY',  
    'Accept': 'application/json'  
  }  
});

## **3\. Available Endpoints**

The API exposes the following entities. Note that you can request a collection or a single item by ID.

| Entity Name | Collection Endpoint | Single Item Endpoint | Description |
| :---- | :---- | :---- | :---- |
| **Product Detail** | /DnaFactProductDetailDaily | /DnaFactProductDetailDaily/Id/{Id} | Daily product details (revenue, quantities, tags). |
| **Product Sales (Daily)** | /DnaFactProductSalesDaily | /DnaFactProductSalesDaily/Id/{Id} | Daily product sales rolled up by channel/payment method. |
| **Product Sales (Hourly)** | /DnaFactProductSalesHourly | /DnaFactProductSalesHourly/Id/{Id} | Hourly sales data (includes ReportHour). |
| **Revenue (Daily)** | /DnaFactRevenueDaily | /DnaFactRevenueDaily/Id/{Id} | Daily aggregated revenue across multiple categories. |

## **4\. Query Capabilities**

Since the API is built on Azure Data API Builder, it supports OData-inspired query parameters for shaping, filtering, and paginating data.

**Note on URL Encoding:** Always URL-encode your query parameters in the frontend app (e.g., using URLSearchParams or encodeURIComponent in JavaScript).

### **4.1. Field Selection (Projection): $select**

Use the $select parameter to specify exactly which fields you want the API to return. This reduces payload size and improves performance.

* **Syntax:** Comma-separated list of exact field names.  
* **Example:** ?$select=ReportDate,Revenue,OrderCount

### **4.2. Sorting: $orderby**

Use the $orderby parameter to sort the results. If omitted, DAB sorts by the primary key by default.

* **Syntax:** Comma-separated list of fields, optionally followed by asc (default) or desc.  
* **Example:** ?$orderby=ReportDate desc, NetRevenue asc

### **4.3. Filtering: $filter**

Use the $filter parameter to restrict which records are returned. The API uses standard OData logical operators.

| Operator | Meaning | Example |
| :---- | :---- | :---- |
| eq | Equal | ?$filter=DnaVenueId eq 'V123' |
| ne | Not equal | ?$filter=PaymentMethod ne 'Cash' |
| gt | Greater than | ?$filter=Revenue gt 1000 |
| ge | Greater than or equal | ?$filter=OrderCount ge 50 |
| lt | Less than | ?$filter=Quantity lt 10 |
| le | Less than or equal | ?$filter=ReportHour le 12 |
| and | Logical AND | ?$filter=Revenue gt 100 and OrderCount lt 5 |
| or | Logical OR | ?$filter=SalesChannel eq 'Web' or SalesChannel eq 'App' |
| not | Logical NOT | ?$filter=not (PaymentMethod eq 'Card') |
| ( ) | Grouping | ?$filter=(Revenue gt 100\) and (SalesChannel eq 'Web') |

**Important Filtering Notes:**

* **Strings:** Must be wrapped in single quotes (e.g., 'Web').  
* **Dates/DateTimes:** Must be unquoted ISO 8601 UTC format. (e.g., ?$filter=ReportDate ge 2024-01-01T00:00:00Z).

### **4.4. Pagination: $first and $after**

Data API Builder uses cursor-based pagination.

* **$first (Page Size):** An integer specifying the maximum number of items to return (default is typically 100).  
* **$after (Cursor):** An opaque string token returned by the previous query to fetch the next set of data.

*Example:* 1\. Initial Request: ?$first=50

2\. Look at the nextLink string in the response.

3\. Next Page Request: Extract the $after value from the nextLink and append it to your next API call.

## **5\. API Response Structure**

When querying a collection endpoint, the API returns a JSON object containing a value array. If there is more data available, a nextLink string is included for cursor pagination.

{  
  "value": \[  
    {  
      "Id": "12345",  
      "ReportDate": "2024-03-01T00:00:00Z",  
      "Revenue": 500.50,  
      "OrderCount": 12  
    },  
    { ... }  
  \],  
  "nextLink": "\[https://data.24indoor.bi/api/DnaFactRevenueDaily?$after=e30%3D\](https://data.24indoor.bi/api/DnaFactRevenueDaily?$after=e30%3D)"  
}

## **6\. Full Query Example**

Here is an example of a complete, optimized request a frontend application might make to get a leaderboard of top-selling products for a specific venue, fetching the top 20 items:

GET /api/DnaFactProductSalesDaily?$select=DnaProductId,Revenue,OrderCount&$filter=DnaVenueId eq 'VENUE\_1' and ReportDate ge 2024-03-01T00:00:00Z&$orderby=Revenue desc&$first=20

**JavaScript Fetch Implementation:**

const fetchTopProducts \= async (venueId, startDate) \=\> {  
  const baseUrl \= '\[https://data.24indoor.bi/api/DnaFactProductSalesDaily\](https://data.24indoor.bi/api/DnaFactProductSalesDaily)';  
    
  const params \= new URLSearchParams({  
    $select: 'DnaProductId,Revenue,OrderCount',  
    $filter: \`DnaVenueId eq '${venueId}' and ReportDate ge ${startDate}T00:00:00Z\`,  
    $orderby: 'Revenue desc',  
    $first: 20  
  });

  const response \= await fetch(\`${baseUrl}?${params.toString()}\`, {  
    method: 'GET',  
    headers: {  
      'x-api-key': 'YOUR\_API\_KEY',  
      'Accept': 'application/json'  
    }  
  });

  if (\!response.ok) throw new Error('Network response was not ok');  
    
  const data \= await response.json();  
  return data.value; // Array of results  
};  
