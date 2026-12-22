// Leaflet Map Implementation for Bản Đồ Mai Anh Đào

// Initialize Leaflet map
var osmBounds = null;
var osmBoundsRectangle = null;

function initLeafletMap() {
    // Get OSM bounds first
    $.request('AppHelper::onGetOsmBounds', {
        success: function(data) {
            if (data.success && data.bounds) {
                osmBounds = data.bounds;
                setupMapWithBounds();
            } else {
                setupMapDefault();
            }
        },
        error: function() {
            setupMapDefault();
        }
    });
}

function setupMapWithBounds() {
    // Calculate center from bounds
    var centerLat = (osmBounds.minlat + osmBounds.maxlat) / 2;
    var centerLon = (osmBounds.minlon + osmBounds.maxlon) / 2;
    
    // Create map instance with bounds (disable default zoom control, we'll add custom one)
    rootMap = L.map('map', {
        center: [centerLat, centerLon],
        zoom: MapSettings.defaultZoom,
        maxZoom: MapSettings.maxZoom,
        minZoom: MapSettings.minZoom,
        maxBounds: [
            [osmBounds.minlat, osmBounds.minlon],
            [osmBounds.maxlat, osmBounds.maxlon]
        ],
        maxBoundsViscosity: 1.0, // Prevent panning outside bounds
        zoomControl: false // Disable default zoom control
    });

    // Add OpenStreetMap tile layer (using public OSM tiles temporarily)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
        tileSize: 256,
        zoomOffset: 0
    }).addTo(rootMap);
    
    // TODO: Switch back to self-hosted tiles when ready
    // L.tileLayer('/tiles/{z}/{x}/{y}.png', {
    //     attribution: '',
    //     maxZoom: 19,
    //     tileSize: 256,
    //     zoomOffset: 0
    // }).addTo(rootMap);

    // Add boundary rectangle
    osmBoundsRectangle = L.rectangle([
        [osmBounds.minlat, osmBounds.minlon],
        [osmBounds.maxlat, osmBounds.maxlon]
    ], {
        color: "#ff7800",
        weight: 2,
        fill: false,
        dashArray: "5, 5"
    }).addTo(rootMap);

    // Fit map to bounds
    rootMap.fitBounds([
        [osmBounds.minlat, osmBounds.minlon],
        [osmBounds.maxlat, osmBounds.maxlon]
    ]);

    initializeMapControls();
}

function setupMapDefault() {
    // Create map instance (fallback, disable default zoom control)
    rootMap = L.map('map', {
        center: MapSettings.defaultCenter,
        zoom: MapSettings.defaultZoom,
        maxZoom: MapSettings.maxZoom,
        minZoom: MapSettings.minZoom,
        zoomControl: false // Disable default zoom control
    });

    // Add OpenStreetMap tile layer (using public OSM tiles temporarily)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
        tileSize: 256,
        zoomOffset: 0
    }).addTo(rootMap);
    
    // TODO: Switch back to self-hosted tiles when ready
    // L.tileLayer('/tiles/{z}/{x}/{y}.png', {
    //     attribution: '',
    //     maxZoom: 19,
    //     tileSize: 256,
    //     zoomOffset: 0
    // }).addTo(rootMap);

    initializeMapControls();
}

function initializeMapControls() {

    // Add zoom controls
    L.control.zoom({
        position: 'bottomright'
    }).addTo(rootMap);

    // Initialize markers (no clustering)
    markerClusters = {}; // Keep for compatibility but not used
    allMarkers = {};

    // GPS location marker
    rootMapMarker = null;

    // Set current location marker
    setRootMapMarker = function(lat, lng) {
        if (!rootMapMarker) {
            var icon = L.divIcon({
                className: 'current-location-marker',
                html: '<div style="width: 20px; height: 20px; background: #3388ff; border: 3px solid white; border-radius: 50%; box-shadow: 0 2px 5px rgba(0,0,0,0.3);"></div>',
                iconSize: [20, 20],
                iconAnchor: [10, 10]
            });
            rootMapMarker = L.marker([lat, lng], { icon: icon }).addTo(rootMap);
        } else {
            rootMapMarker.setLatLng([lat, lng]);
        }
    };

    // Get current location (only focus if within bounds)
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(function (position) {
            var lat = position.coords.latitude;
            var lng = position.coords.longitude;
            
            // Only set marker and focus if within bounds
            if (isWithinBounds(lat, lng)) {
                setRootMapMarker(lat, lng);
                rootMap.setView([lat, lng], MapSettings.defaultZoom);
            } else {
                // User is outside bounds, just set marker but don't focus
                setRootMapMarker(lat, lng);
                // Don't change map view - keep current view
            }
        }, function(error) {
            console.log('Geolocation error:', error);
        });
    }

    // Load initial data
    loadMapData();
}

// Load map data from server
function loadMapData() {
    $.request('AppHelper::onFilter', {
        data: {
            mainFilter: mainFilter,
            filters: []
        },
        success: function (data) {
            if (data.success && data.results) {
                updateMapMarkers(data.results);
                // Cache data for list rendering
                if (data.locations) {
                    allRequestsCache = data.locations; // Keep variable name for compatibility
                    
                    // Render location list after data is loaded
                    if (typeof renderLocationList === 'function') {
                        // Check if auto update is enabled
                        var visibleLocations = [];
                        if ($('#autoUpdateMapCheckbox').is(':checked') && rootMap) {
                            if (typeof filterLocationsByMapBounds === 'function') {
                                visibleLocations = filterLocationsByMapBounds();
                            } else {
                                visibleLocations = allRequestsCache;
                            }
                        } else {
                            // Show all locations (filter by flower_status if any)
                            if (typeof filterLocationsFromCache === 'function') {
                                visibleLocations = filterLocationsFromCache();
                            } else {
                                visibleLocations = allRequestsCache;
                            }
                        }
                        renderLocationList(visibleLocations);
                    }
                }
            }
        }
    });
    
    // Load festival points
    loadFestivalPoints();
}

// Load and display festival points
var festivalMarkers = [];
function loadFestivalPoints() {
    $.request('AppHelper::onGetFestivalPoints', {
        success: function (data) {
            if (data.success && data.festival_points) {
                updateFestivalMarkers(data.festival_points);
            }
        },
        error: function() {
            console.log('Failed to load festival points');
        }
    });
}

// Update festival markers on map with ripple effect
function updateFestivalMarkers(festivalPoints) {
    if (!rootMap) {
        return;
    }
    
    // Clear existing festival markers
    festivalMarkers.forEach(function(marker) {
        rootMap.removeLayer(marker);
    });
    festivalMarkers = [];
    
    // Create markers for each festival point
    festivalPoints.forEach(function(point) {
        if (!point.coordinate_lat || !point.coordinate_long) {
            return;
        }
        
        festivalMarkers.push(createFestivalMarker(point));
    });

    // Các điểm sự kiện sát nhau gộp thành một nút có số, phóng to thì tách ra
    if (festivalGroup) rootMap.removeLayer(festivalGroup);
    festivalGroup = L.markerClusterGroup({
        maxClusterRadius: 44,
        showCoverageOnHover: false,
        iconCreateFunction: function(c) {
            var live = c.getAllChildMarkers().some(function(m) { return m.options.live; });
            return festivalIcon(live, c.getChildCount());
        }
    });
    festivalMarkers.forEach(function(m) { festivalGroup.addLayer(m); });
    rootMap.addLayer(festivalGroup);
}
var festivalGroup = null;

// Sự kiện còn chương trình chưa kết thúc thì nút màu hồng có vòng sóng; đã qua thì nút nhỏ, màu mực
function festivalLive(point) {
    var now = Date.now();
    return (point.programs || []).some(function(p) {
        return p.end_time && new Date(p.end_time.replace(' ', 'T') + '+07:00').getTime() > now;
    });
}
function festivalIcon(live, count) {
    return L.divIcon({
        className: 'festival-marker',
        html: '<div class="fest-pin' + (live ? ' is-live' : '') + '"><i class="fa fa-calendar-alt"></i>' + (count > 1 ? '<b>' + count + '</b>' : '') + '</div>',
        iconSize: [28, 38],
        iconAnchor: [14, 46] // ghim đứng phía trên toạ độ để không che điểm hoa
    });
}

// Create festival marker with ripple effect
function createFestivalMarker(point) {
    var lat = point.coordinate_lat;
    var lng = point.coordinate_long;
    
    var live = festivalLive(point);
    var marker = L.marker([lat, lng], { icon: festivalIcon(live, 1), live: live, title: point.name });
    
    // Add click event to show modal
    marker.on('click', function() {
        showFestivalPointModal(point);
    });
    
    return marker;
}

// Show festival point detail modal
function showFestivalPointModal(point) {
    var html = '<div class="modal-content">';
    html += '<div class="modal-header">';
    html += '<h5 class="modal-title"><i class="fa fa-calendar-alt me-2"></i>' + escapeHtml(point.name) + '</h5>';
    html += '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>';
    html += '</div>';
    html += '<div class="modal-body">';
    
    // Address
    if (point.address) {
        html += '<p class="mb-2"><i class="fa fa-map-marker-alt me-2 text-muted"></i>' + escapeHtml(point.address) + '</p>';
    }
    
    // Programs
    if (point.programs && point.programs.length > 0) {
        html += '<hr class="my-3">';
        html += '<h6 class="mb-3"><i class="fa fa-list me-2"></i>Chương trình lễ hội</h6>';
        html += '<div class="festival-programs">';
        point.programs.forEach(function(program) {
            html += '<div class="festival-program-item mb-3 p-3 border rounded">';
            if (program.program_name) {
                html += '<h6 class="mb-2">' + escapeHtml(program.program_name) + '</h6>';
            }
            if (program.start_time && program.end_time) {
                var startTime = new Date(program.start_time);
                var endTime = new Date(program.end_time);
                html += '<p class="mb-1 text-muted small">';
                html += '<i class="fa fa-clock me-1"></i>';
                html += formatDateTime(startTime) + ' - ' + formatDateTime(endTime);
                html += '</p>';
            }
            if (program.program_description) {
                html += '<p class="mb-0 white-space-pre-wrap">' + escapeHtml(program.program_description) + '</p>';
            }
            html += '</div>';
        });
        html += '</div>';
    }
    
    // Images Gallery
    if (point.images && point.images.length > 0) {
        html += '<hr class="my-3">';
        html += '<div class="festival-images-gallery">';
        var imagesLabel = transMessages.images || 'Hình ảnh';
        html += '<h6 class="mb-3"><i class="fa fa-images me-2"></i>' + escapeHtml(imagesLabel) + ' (' + point.images.length + ')</h6>';
        html += '<div class="row g-2">';
        point.images.forEach(function(img, index) {
            html += '<div class="col-4 col-md-3">';
            html += '<div class="gallery-thumbnail-wrapper" style="position: relative; padding-bottom: 100%; overflow: hidden; border-radius: 8px; cursor: pointer; background: #f0f0f0;" data-image-index="' + index + '" data-image-src="' + escapeHtml(img) + '">';
            html += '<img src="' + escapeHtml(img) + '" class="gallery-thumbnail" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: cover;" />';
            html += '</div>';
            html += '</div>';
        });
        html += '</div>';
        html += '</div>';
    }
    
    html += '</div>';
    html += '<div class="modal-footer">';
    if (point.coordinate_lat && point.coordinate_long) {
        var directionsLabel = transMessages.directions || 'Chỉ đường';
        html += '<a href="https://www.google.com/maps/dir/?api=1&destination=' + point.coordinate_lat + ',' + point.coordinate_long + '" target="_blank" class="btn btn-primary">';
        html += '<i class="fa fa-directions me-2"></i>' + escapeHtml(directionsLabel) + '</a>';
    }
    var closeLabel = transMessages.close || 'Đóng';
    html += '<button type="button" class="btn btn-secondary" data-bs-dismiss="modal">' + escapeHtml(closeLabel) + '</button>';
    html += '</div>';
    html += '</div>';
    
    // Create and show modal - use EXACT same approach as showLocationDetailModal
    var modal = $('<div class="modal fade" tabindex="-1"><div class="modal-dialog modal-lg modal-dialog-bg">' + html + '</div></div>');
    $('body').append(modal);
    
    // Attach gallery click handlers after modal is shown
    modal.on('shown.bs.modal', function() {
        // Attach click handlers to gallery thumbnails
        modal.find('.gallery-thumbnail-wrapper').on('click', function() {
            var imgSrc = $(this).data('image-src');
            if (imgSrc && typeof showImageModal === 'function') {
                showImageModal(imgSrc);
            }
        });
    });
    
    // Check if bootstrap is available
    if (typeof bootstrap !== 'undefined') {
        var bsModal = new bootstrap.Modal(modal[0]);
        bsModal.show();
    } else {
        // Fallback: try to show using jQuery if Bootstrap 5 not available
        console.error('Bootstrap 5 is not available');
        modal.modal('show');
    }
    
    // Remove modal from DOM after hidden
    modal.on('hidden.bs.modal', function() {
        modal.remove();
    });
}

// Format datetime for display
function formatDateTime(date) {
    if (!date || isNaN(date.getTime())) {
        return '';
    }
    var day = String(date.getDate()).padStart(2, '0');
    var month = String(date.getMonth() + 1).padStart(2, '0');
    var year = date.getFullYear();
    var hours = String(date.getHours()).padStart(2, '0');
    var minutes = String(date.getMinutes()).padStart(2, '0');
    return day + '/' + month + '/' + year + ' ' + hours + ':' + minutes;
}

// Create cherry blossom SVG marker with custom color
function createCherryBlossomIcon(color) {
    // Default color if not provided
    color = color || '#ff506e';
    
    // Escape color for use in SVG (ensure it's a valid hex color)
    var safeColor = color.replace(/[<>"']/g, '');
    
    // SVG template with color placeholder (using data URL)
    var svgString = '<?xml version="1.0" encoding="utf-8"?><svg width="64px" height="64px" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" aria-hidden="true" role="img" preserveAspectRatio="xMidYMid meet">' +
        '<g fill="#ffffff">' +
        '<path d="M36.1 2C35.7 3.9 34 5.4 32 5.4c-2 0-3.7-1.5-4.1-3.4c-3.1 1.7-5.3 5.6-5.3 12.3c0 9.3 9.4 20.5 9.4 20.5s9.4-11.2 9.4-20.5c0-6.7-2.2-10.6-5.3-12.3"></path>' +
        '<path d="M62 24.3c-1.9.4-3.8-.5-4.7-2.4c-.9-1.9-.4-4.1 1.1-5.4c-2.8-2.2-7.1-2.5-12.9.4c-8 4.2-13.5 17.9-13.5 17.9s13.7 4 21.7-.1c5.8-2.9 8.2-6.7 8.3-10.4"></path>' +
        '<path d="M2 24.3c1.9.4 3.8-.5 4.7-2.4c.9-1.9.4-4.1-1.1-5.4c2.8-2.2 7.1-2.5 12.9.4C26.5 21 32 34.7 32 34.7s-13.7 4-21.7-.1C4.5 31.8 2.1 28 2 24.3"></path>' +
        '<path d="M46.5 61.9c-.7-1.9-.1-4 1.5-5.2c1.6-1.2 3.8-1 5.2.3c1.6-3.3 1.3-7.8-2.3-13.3C45.8 36.1 32 32.5 32 32.5S30.3 47.3 35.4 55c3.6 5.5 7.6 7.4 11.1 6.9"></path>' +
        '<path d="M17.5 61.9c.7-1.9.1-4-1.5-5.2c-1.6-1.2-3.8-1-5.2.3c-1.6-3.3-1.3-7.8 2.3-13.3C18.2 36.1 32 32.5 32 32.5s1.7 14.8-3.4 22.5c-3.6 5.5-7.6 7.4-11.1 6.9"></path>' +
        '</g>' +
        '<g fill="' + safeColor + '">' +
        '<path d="M35.6 5.7c-.4 1.7-1.9 3-3.6 3s-3.2-1.3-3.6-3c-2.7 1.5-4.6 4.9-4.6 10.8c0 8.2 8.3 18 8.3 18s8.3-9.8 8.3-18c-.1-5.9-2-9.3-4.8-10.8"></path>' +
        '<path d="M58.3 25.3c-1.6.4-3.4-.4-4.1-2.1c-.8-1.7-.3-3.6 1-4.7c-2.5-1.9-6.3-2.2-11.3.3C36.8 22.4 32 34.4 32 34.4s12 3.5 19.1-.1c5-2.5 7.1-5.8 7.2-9"></path>' +
        '<path d="M5.7 25.3c1.6.4 3.4-.4 4.1-2.1c.8-1.7.3-3.6-1-4.7c2.5-1.9 6.3-2.2 11.3.3c7 3.6 11.9 15.6 11.9 15.6s-12 3.5-19.1-.1c-5-2.5-7.1-5.8-7.2-9"></path>' +
        '<path d="M44.7 58.3c-.6-1.6-.1-3.6 1.4-4.6s3.3-.9 4.6.3c1.4-2.9 1.1-6.8-2-11.6c-4.6-6.8-16.7-10-16.7-10s-1.5 13 3 19.7c3.2 4.9 6.6 6.6 9.7 6.2"></path>' +
        '<path d="M19.3 58.3c.6-1.6.1-3.6-1.4-4.6s-3.3-.9-4.6.3c-1.4-2.9-1.1-6.8 2-11.6c4.5-6.7 16.6-9.9 16.6-9.9s1.5 13-3 19.7c-3.1 4.8-6.5 6.5-9.6 6.1"></path>' +
        '</g>' +
        '<g fill="#ffffff">' +
        '<path d="M28.7 40.9l-1.2-.6l7.8-17.2l1.2.6z"></path>' +
        '<path d="M37.5 23.3c0 .9-.6 1.7-1.5 1.7s-1.6-.7-1.7-1.6c0-.9.6-1.7 1.5-1.7s1.6.7 1.7 1.6"></path>' +
        '<path d="M29.7 40.5c0 .9-.6 1.7-1.5 1.7s-1.6-.7-1.7-1.6c0-.9.6-1.7 1.5-1.7s1.7.7 1.7 1.6"></path>' +
        '<path d="M23.9 36.4l-.5-1.3l16.7-7.5l.5 1.3z"></path>' +
        '<path d="M41.9 28.3c-.1.9-.8 1.6-1.7 1.5c-.9-.1-1.5-.9-1.5-1.8c.1-.9.8-1.6 1.7-1.5c.9.1 1.6.9 1.5 1.8"></path>' +
        '<path d="M25.3 35.9c-.1.9-.8 1.6-1.7 1.5c-.9-.1-1.5-.9-1.5-1.8c.1-.9.8-1.6 1.7-1.5s1.5.9 1.5 1.8"></path>' +
        '<path d="M39.9 36.7l-16.4-8.1l.6-1.3l16.4 8.1z"></path>' +
        '<path d="M40.3 37.7c-.9 0-1.6-.7-1.7-1.6c0-.9.6-1.7 1.5-1.7s1.6.7 1.7 1.6c.1.9-.6 1.7-1.5 1.7"></path>' +
        '<path d="M23.9 29.6c-.9 0-1.6-.7-1.7-1.6c0-.9.6-1.7 1.5-1.7s1.6.7 1.7 1.6c0 .9-.7 1.7-1.5 1.7"></path>' +
        '<path d="M35 41l-7.2-17.4L29 23l7.2 17.4z"></path>' +
        '<path d="M35.5 42.4c-.9-.1-1.5-.9-1.5-1.8c.1-.9.8-1.6 1.7-1.5c.9.1 1.5.9 1.5 1.8c-.1.9-.8 1.6-1.7 1.5"></path>' +
        '<path d="M28.3 24.9c-.9-.1-1.5-.9-1.5-1.8s.8-1.6 1.7-1.5s1.5.9 1.5 1.8c-.1.9-.9 1.6-1.7 1.5"></path>' +
        '<ellipse cx="32" cy="32" rx="3.4" ry="3.5"></ellipse>' +
        '</g>' +
        '</svg>';
    
    // Convert SVG string to data URL (more efficient, no memory leak)
    var encodedSvg = encodeURIComponent(svgString);
    var dataUrl = 'data:image/svg+xml;charset=utf-8,' + encodedSvg;
    
    // Create Leaflet icon
    return L.icon({
        iconUrl: dataUrl,
        iconSize: [25, 25], // Size of the icon
        iconAnchor: [12.5, 12.5], // Point of the icon which will correspond to marker's location (bottom center)
        popupAnchor: [0, -12.5] // Point from which the popup should open relative to the iconAnchor
    });
}

// Update map markers from GeoJSON data
function updateMapMarkers(geojsonData) {
    if (!geojsonData || typeof geojsonData !== 'object') {
        console.warn('updateMapMarkers: Invalid geojsonData', geojsonData);
        return;
    }
    
    if (!rootMap) {
        console.warn('updateMapMarkers: rootMap not initialized');
        return;
    }
    
    // Clear existing markers
    clearAllMarkers();

    // Process each flower status group (keys are flower_status slugs)
    for (var statusSlug in geojsonData) {
        if (!geojsonData.hasOwnProperty(statusSlug)) continue;

        var featureCollection = geojsonData[statusSlug];
        if (!featureCollection || !featureCollection.features || featureCollection.features.length === 0) {
            console.log('No features for status:', statusSlug);
            continue;
        }

        console.log('Processing status:', statusSlug, 'with', featureCollection.features.length, 'features');

        // Get flower status color from first feature
        var color = '#3388ff'; // default color
        if (featureCollection.features.length > 0 && featureCollection.features[0].properties) {
            var props = featureCollection.features[0].properties;
            if (props.flower_status_color) {
                color = props.flower_status_color;
            } else if (props.flower_status && props.flower_status.color) {
                color = props.flower_status.color;
            }
        }

        // Create markers for each feature (no clustering - add directly to map)
        var markers = [];
        featureCollection.features.forEach(function(feature) {
            if (!feature.geometry || !feature.geometry.coordinates) {
                console.warn('Invalid feature geometry:', feature);
                return;
            }
            
            var lat = feature.geometry.coordinates[1];
            var lng = feature.geometry.coordinates[0];
            var props = feature.properties;

            if (isNaN(lat) || isNaN(lng)) {
                console.warn('Invalid coordinates:', lat, lng);
                return;
            }

            // Get color for this specific feature (may differ from group color)
            var featureColor = color;
            if (props.flower_status_color) {
                featureColor = props.flower_status_color;
            } else if (props.flower_status && props.flower_status.color) {
                featureColor = props.flower_status.color;
            }

            // Create cherry blossom icon with custom color
            var icon = createCherryBlossomIcon(featureColor);

            var marker = L.marker([lat, lng], { icon: icon });
            
            // Add popup
            // var popupContent = createMarkerPopup(props);
            // marker.bindPopup(popupContent);

            // Add click handler
            marker.on('click', function() {
                if (typeof showLocationDetail === 'function') {
                    showLocationDetail(props.id);
                }
            });

            // Add marker directly to map (no clustering)
            marker.addTo(rootMap);
            
            markers.push(marker);
            allMarkers[props.id] = marker;
        });

        if (markers.length > 0) {
            console.log('Added', markers.length, 'markers for status:', statusSlug);
        }
    }
    
    console.log('Total marker clusters:', Object.keys(markerClusters).length);
}

// Create marker popup content
function createMarkerPopup(props) {
    var html = '<div class="marker-popup">';
    
    if (props.title) {
        html += '<h6 class="mb-2">' + escapeHtml(props.title) + '</h6>';
    }
    
    if (props.flower_status_name) {
        html += '<p class="mb-1"><small><span style="display: inline-block; width: 12px; height: 12px; background: ' + props.flower_status_color + '; border-radius: 50%; margin-right: 5px;"></span>' + escapeHtml(props.flower_status_name) + '</small></p>';
    }
    
    if (props.tree_count) {
        var treeLabel = transMessages.tree || 'cây';
        html += '<p class="mb-1"><small><i class="fa fa-tree"></i> ' + props.tree_count + ' ' + escapeHtml(treeLabel) + '</small></p>';
    }
    
    if (props.address) {
        html += '<p class="mb-1"><small><i class="fa fa-map-marker-alt"></i> ' + escapeHtml(props.address.substring(0, 50)) + (props.address.length > 50 ? '...' : '') + '</small></p>';
    }
    
    if (props.image) {
        html += '<img src="' + props.image + '" style="width: 100%; max-width: 200px; border-radius: 4px; margin-top: 5px;" />';
    }
    
    html += '<div class="mt-2">';
    // Try to find location in cache and pass object, otherwise fallback to ID
    html += '<button class="btn btn-sm btn-primary" onclick="(function() { var loc = typeof allRequestsCache !== \'undefined\' ? allRequestsCache.find(function(l) { return l.id === ' + props.id + '; }) : null; if(loc) { showLocationDetail(loc); } else { showLocationDetail(' + props.id + '); } })()">Xem chi tiết</button>';
    if (props.coordinate_lat && props.coordinate_long) {
        html += '<a href="https://www.google.com/maps/dir/?api=1&destination=' + props.coordinate_lat + ',' + props.coordinate_long + '" target="_blank" class="btn btn-sm btn-secondary ms-1">Chỉ đường</a>';
    }
    html += '</div>';
    
    html += '</div>';
    return html;
}

// Clear all markers
function clearAllMarkers() {
    // Remove all markers directly from map
    for (var markerId in allMarkers) {
        if (allMarkers.hasOwnProperty(markerId) && allMarkers[markerId]) {
            rootMap.removeLayer(allMarkers[markerId]);
        }
    }
    
    // Also clear cluster groups if any (for compatibility)
    for (var statusId in markerClusters) {
        if (markerClusters.hasOwnProperty(statusId)) {
            rootMap.removeLayer(markerClusters[statusId]);
            if (markerClusters[statusId].clearLayers) {
                markerClusters[statusId].clearLayers();
            }
        }
    }
    
    markerClusters = {};
    allMarkers = {};
}

// Geocoding with self-hosted OSM data
function geocodeAddress(address, callback) {
    // Use self-hosted search
    $.request('AppHelper::onSearchOsmPoi', {
        data: {
            q: address,
            limit: 5
        },
        success: function(data) {
            if (data.success && data.results && data.results.length > 0) {
                var results = data.results.map(function(item) {
                    return {
                        display_name: item.name + (item.address ? ', ' + item.address : ''),
                        lat: parseFloat(item.lat),
                        lng: parseFloat(item.lng),
                        osm_id: item.osm_id,
                        type: item.type
                    };
                });
                callback(null, results);
            } else {
                // Fallback to Nominatim if no results
                geocodeAddressNominatim(address, callback);
            }
        },
        error: function() {
            // Fallback to Nominatim on error
            geocodeAddressNominatim(address, callback);
        }
    });
}

// Fallback: Geocoding with Nominatim
function geocodeAddressNominatim(address, callback) {
    var url = 'https://nominatim.openstreetmap.org/search?format=json&q=' + encodeURIComponent(address) + '&limit=5';
    
    $.ajax({
        url: url,
        type: 'GET',
        dataType: 'json',
        headers: {
            'User-Agent': 'Bản Đồ Mai Anh Đào'
        },
        success: function(data) {
            if (data && data.length > 0) {
                var results = data.map(function(item) {
                    return {
                        display_name: item.display_name,
                        lat: parseFloat(item.lat),
                        lng: parseFloat(item.lon)
                    };
                });
                callback(null, results);
            } else {
                callback('Không tìm thấy địa chỉ', null);
            }
        },
        error: function(xhr, status, error) {
            callback('Lỗi khi tìm kiếm địa chỉ: ' + error, null);
        }
    });
}

// Reverse geocoding - find nearest POI or use Nominatim
function reverseGeocode(lat, lng, callback) {
    // Try to find nearest POI in database first
    // For now, use Nominatim as it's more accurate for reverse geocoding
    var url = 'https://nominatim.openstreetmap.org/reverse?format=json&lat=' + lat + '&lon=' + lng + '&zoom=18&addressdetails=1';
    
    $.ajax({
        url: url,
        type: 'GET',
        dataType: 'json',
        headers: {
            'User-Agent': 'Bản Đồ Mai Anh Đào'
        },
        success: function(data) {
            if (data && data.display_name) {
                callback(null, data.display_name);
            } else {
                callback('Không tìm thấy địa chỉ', null);
            }
        },
        error: function(xhr, status, error) {
            callback('Lỗi khi lấy địa chỉ: ' + error, null);
        }
    });
}

// Zoom and pan map to a specific location
// Expose to global scope for onclick handlers
window.zoomToLocation = function(lat, lng) {
    if (!rootMap) {
        console.warn('zoomToLocation: rootMap is not initialized');
        return;
    }
    
    var zoomLevel = 16; // Zoom level for detail view
    
    // Use flyTo for smooth animation, or setView for instant
    if (rootMap.flyTo) {
        rootMap.flyTo([lat, lng], zoomLevel, {
            duration: 0.8,
            easeLinearity: 0.25
        });
    } else {
        rootMap.setView([lat, lng], zoomLevel);
    }
};

// Show location detail (similar to showRequestDetail)
// Accepts location object directly (no API call needed)
// Expose to global scope for onclick handlers
window.showLocationDetail = function(location) {
    if (!location) {
        console.error('showLocationDetail: location is required');
        return;
    }
    
    // If location is just an ID (backward compatibility), try to find it in cache
    if (typeof location === 'number' || (typeof location === 'string' && /^\d+$/.test(location))) {
        console.warn('showLocationDetail: locationId provided, but direct location object is preferred');
        // Try to find in cached locations
        if (typeof allRequestsCache !== 'undefined' && allRequestsCache) {
            var locationId = parseInt(location);
            var foundLocation = allRequestsCache.find(function(loc) {
                return loc.id === locationId;
            });
            if (foundLocation) {
                location = foundLocation;
            } else {
                console.error('showLocationDetail: Location not found in cache');
                return;
            }
        } else {
            console.error('showLocationDetail: Location cache not available');
            return;
        }
    }
    
    // Zoom to location if coordinates are available
    if (location.coordinate_lat && location.coordinate_long) {
        var lat = parseFloat(location.coordinate_lat);
        var lng = parseFloat(location.coordinate_long);
        if (!isNaN(lat) && !isNaN(lng) && typeof zoomToLocation === 'function') {
            zoomToLocation(lat, lng);
        }
    }
    
    // Show modal with location data
    showLocationDetailModal(location);
};

// Show location detail modal
function showLocationDetailModal(location) {
      var html = '<div class="modal-content">';
    html += '<div class="modal-header">';
    
    // Modal title with SVG icon and flower status text
    var titleText = 'Điểm hoa mai anh đào';
    var titleColor = '#3388ff';
    if (location.flower_status) {
        titleText = 'Điểm có ' + escapeHtml(location.flower_status.name) + ' hoa mai anh đào';
        titleColor = location.flower_status.color;
    }
    
    html += '<h5 class="modal-title d-flex align-items-center" style="color: ' + titleColor + ';">';
    html += '<svg width="24" height="24" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" class="me-2" style="flex-shrink: 0;">';
    html += '<g fill="currentColor">';
    html += '<path d="M36.1 2C35.7 3.9 34 5.4 32 5.4c-2 0-3.7-1.5-4.1-3.4c-3.1 1.7-5.3 5.6-5.3 12.3c0 9.3 9.4 20.5 9.4 20.5s9.4-11.2 9.4-20.5c0-6.7-2.2-10.6-5.3-12.3"></path>';
    html += '<path d="M62 24.3c-1.9.4-3.8-.5-4.7-2.4c-.9-1.9-.4-4.1 1.1-5.4c-2.8-2.2-7.1-2.5-12.9.4c-8 4.2-13.5 17.9-13.5 17.9s13.7 4 21.7-.1c5.8-2.9 8.2-6.7 8.3-10.4"></path>';
    html += '<path d="M2 24.3c1.9.4 3.8-.5 4.7-2.4c.9-1.9.4-4.1-1.1-5.4c2.8-2.2 7.1-2.5 12.9.4C26.5 21 32 34.7 32 34.7s-13.7 4-21.7-.1C4.5 31.8 2.1 28 2 24.3"></path>';
    html += '<path d="M46.5 61.9c-.7-1.9-.1-4 1.5-5.2c1.6-1.2 3.8-1 5.2.3c1.6-3.3 1.3-7.8-2.3-13.3C45.8 36.1 32 32.5 32 32.5S30.3 47.3 35.4 55c3.6 5.5 7.6 7.4 11.1 6.9"></path>';
    html += '<path d="M17.5 61.9c.7-1.9.1-4-1.5-5.2c-1.6-1.2-3.8-1-5.2.3c-1.6-3.3-1.3-7.8 2.3-13.3C18.2 36.1 32 32.5 32 32.5s1.7 14.8-3.4 22.5c-3.6 5.5-7.6 7.4-11.1 6.9"></path>';
    html += '</g>';
    html += '<g fill="currentColor">';
    html += '<path d="M35.6 5.7c-.4 1.7-1.9 3-3.6 3s-3.2-1.3-3.6-3c-2.7 1.5-4.6 4.9-4.6 10.8c0 8.2 8.3 18 8.3 18s8.3-9.8 8.3-18c-.1-5.9-2-9.3-4.8-10.8"></path>';
    html += '<path d="M58.3 25.3c-1.6.4-3.4-.4-4.1-2.1c-.8-1.7-.3-3.6 1-4.7c-2.5-1.9-6.3-2.2-11.3.3C36.8 22.4 32 34.4 32 34.4s12 3.5 19.1-.1c5-2.5 7.1-5.8 7.2-9"></path>';
    html += '<path d="M5.7 25.3c1.6.4 3.4-.4 4.1-2.1c.8-1.7.3-3.6-1-4.7c2.5-1.9 6.3-2.2 11.3.3c7 3.6 11.9 15.6 11.9 15.6s-12 3.5-19.1-.1c-5-2.5-7.1-5.8-7.2-9"></path>';
    html += '<path d="M44.7 58.3c-.6-1.6-.1-3.6 1.4-4.6s3.3-.9 4.6.3c1.4-2.9 1.1-6.8-2-11.6c-4.6-6.8-16.7-10-16.7-10s-1.5 13 3 19.7c3.2 4.9 6.6 6.6 9.7 6.2"></path>';
    html += '<path d="M19.3 58.3c.6-1.6.1-3.6-1.4-4.6s-3.3-.9-4.6.3c-1.4-2.9-1.1-6.8 2-11.6c4.5-6.7 16.6-9.9 16.6-9.9s1.5 13-3 19.7c-3.1 4.8-6.5 6.5-9.6 6.1"></path>';
    html += '</g>';
    html += '<g fill="#ffffff" opacity="0.3">';
    html += '<path d="M28.7 40.9l-1.2-.6l7.8-17.2l1.2.6z"></path>';
    html += '<path d="M37.5 23.3c0 .9-.6 1.7-1.5 1.7s-1.6-.7-1.7-1.6c0-.9.6-1.7 1.5-1.7s1.6.7 1.7 1.6"></path>';
    html += '<path d="M29.7 40.5c0 .9-.6 1.7-1.5 1.7s-1.6-.7-1.7-1.6c0-.9.6-1.7 1.5-1.7s1.7.7 1.7 1.6"></path>';
    html += '<path d="M23.9 36.4l-.5-1.3l16.7-7.5l.5 1.3z"></path>';
    html += '<path d="M41.9 28.3c-.1.9-.8 1.6-1.7 1.5c-.9-.1-1.5-.9-1.5-1.8c.1-.9.8-1.6 1.7-1.5c.9.1 1.6.9 1.5 1.8"></path>';
    html += '<path d="M25.3 35.9c-.1.9-.8 1.6-1.7 1.5c-.9-.1-1.5-.9-1.5-1.8c.1-.9.8-1.6 1.7-1.5s1.5.9 1.5 1.8"></path>';
    html += '<path d="M39.9 36.7l-16.4-8.1l.6-1.3l16.4 8.1z"></path>';
    html += '<path d="M40.3 37.7c-.9 0-1.6-.7-1.7-1.6c0-.9.6-1.7 1.5-1.7s1.6.7 1.7 1.6c.1.9-.6 1.7-1.5 1.7"></path>';
    html += '<path d="M23.9 29.6c-.9 0-1.6-.7-1.7-1.6c0-.9.6-1.7 1.5-1.7s1.6.7 1.7 1.6c0 .9-.7 1.7-1.5 1.7"></path>';
    html += '<path d="M35 41l-7.2-17.4L29 23l7.2 17.4z"></path>';
    html += '<path d="M35.5 42.4c-.9-.1-1.5-.9-1.5-1.8c.1-.9.8-1.6 1.7-1.5c.9.1 1.5.9 1.5 1.8c-.1.9-.8 1.6-1.7 1.5"></path>';
    html += '<path d="M28.3 24.9c-.9-.1-1.5-.9-1.5-1.8s.8-1.6 1.7-1.5s1.5.9 1.5 1.8c-.1.9-.9 1.6-1.7 1.5"></path>';
    html += '<ellipse cx="32" cy="32" rx="3.4" ry="3.5"></ellipse>';
    html += '</g>';
    html += '</svg>';
    html += '<span>' + titleText + '</span>';
    html += '</h5>';
    html += '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>';
    html += '</div>';
    html += '<div class="modal-body">';
    
    if(location.title) {
        html += '<h5 class="mb-2">' + escapeHtml(location.title) + '</h5>';
    }
    // Bloom time range
    if (location.bloom_from || location.bloom_to) {
        var bloomFrom = location.bloom_from || (transMessages.notDefined || 'Chưa xác định');
        var bloomTo = location.bloom_to || (transMessages.notDefined || 'Chưa xác định');
        var bloomTimeLabel = transMessages.bloomTime || 'Thời gian nở hoa';
        html += '<p class="mb-2"><i class="fa fa-calendar-alt me-2"></i><strong>' + escapeHtml(bloomTimeLabel) + ':</strong> ' + escapeHtml(bloomFrom) + ' - ' + escapeHtml(bloomTo) + '</p>';
    }

    // Tree count
    if (location.tree_count) {
        var treeCountLabel = transMessages.treeCount || 'Số lượng cây';
        var treeLabel = transMessages.tree || 'cây';
        html += '<p class="mb-2"><i class="fa fa-tree me-2"></i><strong>' + escapeHtml(treeCountLabel) + ':</strong> ' + location.tree_count + ' ' + escapeHtml(treeLabel) + '</p>';
    }
    
    // Address
    if (location.address) {
        html += '<p class="mb-2"><i class="fa fa-map-marker-alt me-2"></i>' + escapeHtml(location.address) + '</p>';
    }
    
    // Description
    if (location.description) {
        html += '<div class="mb-3"><p style="overflow-wrap: anywhere;">' + escapeHtml(location.description) + '</p></div>';
    }
        
    // Images Gallery (at the end)
    if (location.images && location.images.length > 0) {
        html += '<hr class="my-3">';
        html += '<div class="location-images-gallery">';
        var imagesLabel = transMessages.images || 'Hình ảnh';
        html += '<h6 class="mb-3"><i class="fa fa-images me-2"></i>' + escapeHtml(imagesLabel) + ' (' + location.images.length + ')</h6>';
        html += '<div class="row g-2">';
        location.images.forEach(function(img, index) {
            html += '<div class="col-4 col-md-3">';
            html += '<div class="gallery-thumbnail-wrapper" style="position: relative; padding-bottom: 100%; overflow: hidden; border-radius: 8px; cursor: pointer; background: #f0f0f0;" data-image-index="' + index + '">';
            html += '<img src="' + img + '" class="gallery-thumbnail" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: cover;" />';
            html += '</div>';
            html += '</div>';
        });
        html += '</div>';
        html += '</div>';
    }
    
    html += '</div>';
    html += '<div class="modal-footer">';
    if (location.coordinate_lat && location.coordinate_long) {
        var directionsLabel = transMessages.directions || 'Chỉ đường';
        html += '<a href="https://www.google.com/maps/dir/?api=1&destination=' + location.coordinate_lat + ',' + location.coordinate_long + '" target="_blank" class="btn btn-primary">';
        html += '<i class="fa fa-directions me-2"></i>' + escapeHtml(directionsLabel) + '</a>';
    }
    var closeLabel = transMessages.close || 'Đóng';
    html += '<button type="button" class="btn btn-secondary" data-bs-dismiss="modal">' + escapeHtml(closeLabel) + '</button>';
    html += '</div>';
    html += '</div>';
    
    // Create and show modal
    var modal = $('<div class="modal fade" tabindex="-1"><div class="modal-dialog modal-lg modal-dialog-bg">' + html + '</div></div>');
    $('body').append(modal);
    
    // Attach gallery click handlers after modal is shown
    modal.on('shown.bs.modal', function() {
        // Attach click handlers to gallery thumbnails
        modal.find('.gallery-thumbnail-wrapper').on('click', function() {
            var imageIndex = parseInt($(this).data('image-index'));
            var images = location.images || [];
            if (images.length > 0) {
                openImageCarouselModal(images, imageIndex);
            }
        });
    });
    
    // Check if bootstrap is available
    if (typeof bootstrap !== 'undefined') {
        var bsModal = new bootstrap.Modal(modal[0]);
        bsModal.show();
    } else {
        // Fallback: try to show using jQuery if Bootstrap 5 not available
        console.error('Bootstrap 5 is not available');
        modal.modal('show');
    }
    
    // Remove modal from DOM after hidden
    modal.on('hidden.bs.modal', function() {
        modal.remove();
    });
}

// Get route to location
function getRouteToLocation(destLat, destLon) {
    // Open Google Maps directly with destination
    var url = 'https://www.google.com/maps/dir/?api=1&destination=' + destLat + ',' + destLon;
    
    // Try to get current location to use as origin (optional)
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(function(position) {
            var fromLat = position.coords.latitude;
            var fromLon = position.coords.longitude;
            // Include origin if available
            url += '&origin=' + fromLat + ',' + fromLon;
            window.open(url, '_blank');
        }, function(error) {
            // No GPS, just open with destination
            window.open(url, '_blank');
        });
    } else {
        // No geolocation support, just open with destination
        window.open(url, '_blank');
    }
}

// Open image carousel modal
function openImageCarouselModal(images, startIndex) {
    if (!images || images.length === 0) {
        return;
    }
    
    startIndex = startIndex || 0;
    if (startIndex < 0) startIndex = 0;
    if (startIndex >= images.length) startIndex = images.length - 1;
    
    // Remove existing carousel modal if any
    $('#imageCarouselModal').remove();
    
    // Build carousel HTML
    var carouselHtml = '<div class="modal fade" id="imageCarouselModal" tabindex="-1" aria-hidden="true">';
    carouselHtml += '<div class="modal-dialog modal-fullscreen">';
    carouselHtml += '<div class="modal-content bg-dark">';
    carouselHtml += '<div class="modal-header border-0">';
    var imagesLabel = transMessages.images || 'Hình ảnh';
    carouselHtml += '<h5 class="modal-title text-white">' + escapeHtml(imagesLabel) + ' (' + (startIndex + 1) + ' / ' + images.length + ')</h5>';
    carouselHtml += '<button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Close"></button>';
    carouselHtml += '</div>';
    carouselHtml += '<div class="modal-body p-0 d-flex align-items-center justify-content-center" style="min-height: calc(100vh - 120px);">';
    carouselHtml += '<div id="imageCarousel" class="carousel slide w-100 h-100" data-bs-ride="false" data-bs-interval="false">';
    
    // Carousel indicators
    if (images.length > 1) {
        carouselHtml += '<div class="carousel-indicators">';
        for (var i = 0; i < images.length; i++) {
            carouselHtml += '<button type="button" data-bs-target="#imageCarousel" data-bs-slide-to="' + i + '"';
            if (i === startIndex) {
                carouselHtml += ' class="active" aria-current="true"';
            }
            carouselHtml += ' aria-label="Slide ' + (i + 1) + '"></button>';
        }
        carouselHtml += '</div>';
    }
    
    // Carousel inner
    carouselHtml += '<div class="carousel-inner h-100">';
    images.forEach(function(img, index) {
        carouselHtml += '<div class="carousel-item h-100';
        if (index === startIndex) {
            carouselHtml += ' active';
        }
        carouselHtml += '">';
        carouselHtml += '<div class="d-flex align-items-center justify-content-center h-100 p-3">';
        carouselHtml += '<img src="' + escapeHtml(img) + '" class="d-block img-fluid" style="max-height: calc(100vh - 200px); object-fit: contain;" alt="Hình ' + (index + 1) + '">';
        carouselHtml += '</div>';
        carouselHtml += '</div>';
    });
    carouselHtml += '</div>';
    
    // Carousel controls
    if (images.length > 1) {
        carouselHtml += '<button class="carousel-control-prev" type="button" data-bs-target="#imageCarousel" data-bs-slide="prev">';
        carouselHtml += '<span class="carousel-control-prev-icon" aria-hidden="true"></span>';
        carouselHtml += '<span class="visually-hidden">Previous</span>';
        carouselHtml += '</button>';
        carouselHtml += '<button class="carousel-control-next" type="button" data-bs-target="#imageCarousel" data-bs-slide="next">';
        carouselHtml += '<span class="carousel-control-next-icon" aria-hidden="true"></span>';
        carouselHtml += '<span class="visually-hidden">Next</span>';
        carouselHtml += '</button>';
    }
    
    carouselHtml += '</div>'; // carousel
    carouselHtml += '</div>'; // modal-body
    carouselHtml += '</div>'; // modal-content
    carouselHtml += '</div>'; // modal-dialog
    carouselHtml += '</div>'; // modal
    
    // Append to body
    $('body').append(carouselHtml);
    
    // Show modal
    var carouselModal = new bootstrap.Modal(document.getElementById('imageCarouselModal'));
    carouselModal.show();
    
    // Update title when slide changes
    $('#imageCarousel').on('slid.bs.carousel', function(e) {
        var currentIndex = $(e.relatedTarget).index();
        var imagesLabel = transMessages.images || 'Hình ảnh';
        $('#imageCarouselModal .modal-title').text(imagesLabel + ' (' + (currentIndex + 1) + ' / ' + images.length + ')');
    });
    
    // Clean up when modal is hidden
    $('#imageCarouselModal').on('hidden.bs.modal', function() {
        $(this).remove();
    });
}

// Legacy function for backward compatibility
function openImageModal(imageSrc) {
    openImageCarouselModal([imageSrc], 0);
}

function closeImageModal() {
    var bsModal = bootstrap.Modal.getInstance(document.getElementById('imageCarouselModal'));
    if (bsModal) {
        bsModal.hide();
    }
}

// Utility function to escape HTML
function escapeHtml(text) {
    var map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };
    return text.replace(/[&<>"']/g, function(m) { return map[m]; });
}

// Check if coordinates are within OSM bounds
function isWithinBounds(lat, lng) {
    if (!osmBounds) {
        // No bounds defined, allow all locations
        return true;
    }
    
    return lat >= osmBounds.minlat && 
           lat <= osmBounds.maxlat && 
           lng >= osmBounds.minlon && 
           lng <= osmBounds.maxlon;
}

// GPS Location Control
function addGPSControl() {
    var gpsControl = L.control({ position: 'bottomright' });
    
    gpsControl.onAdd = function(map) {
        var div = L.DomUtil.create('div', 'leaflet-gps-control');
        div.innerHTML = '<button class="rootmap-current-location" title="Vị trí hiện tại"><i class="fa fa-location-arrow"></i></button>';
        
        L.DomEvent.disableClickPropagation(div);
        L.DomEvent.on(div, 'click', function() {
            if (navigator.geolocation) {
                navigator.geolocation.getCurrentPosition(function (position) {
                    var lat = position.coords.latitude;
                    var lng = position.coords.longitude;
                    
                    // Check if location is within bounds
                    if (!isWithinBounds(lat, lng)) {
                        // User is outside allowed area
                        toastr.warning('Bạn đang không nằm trong vùng cho phép');
                        // Still set marker but don't focus
                        setRootMapMarker(lat, lng);
                        return;
                    }
                    
                    // Location is within bounds, proceed normally
                    setRootMapMarker(lat, lng);
                    rootMap.setView([lat, lng], 15);
                    
                    // Reverse geocode to get address
                    reverseGeocode(lat, lng, function(err, address) {
                        if (!err && address) {
                            // Could update address field if in form mode
                            console.log('Current location:', address);
                        }
                    });
                }, function(error) {
                    toastr.error(transMessages.geolocation || 'Không thể lấy vị trí hiện tại');
                });
            } else {
                toastr.error(transMessages.geolocation || 'Trình duyệt không hỗ trợ định vị');
            }
        });
        
        return div;
    };
    
    gpsControl.addTo(rootMap);
}

// Search Location Control
function addSearchControl() {
    // This will be integrated with existing search UI
    // For now, we'll add a simple search function
    window.searchLocationOnMap = function(query) {
        if (!query || query.trim() === '') return;
        
        geocodeAddress(query, function(err, results) {
            if (err || !results || results.length === 0) {
                toastr.error('Không tìm thấy địa chỉ: ' + query);
                return;
            }
            
            // Use first result
            var result = results[0];
            rootMap.setView([result.lat, result.lng], 15);
            
            // Add temporary marker
            if (window.searchMarker) {
                rootMap.removeLayer(window.searchMarker);
            }
            
            var icon = L.divIcon({
                className: 'search-location-marker',
                html: '<div style="width: 20px; height: 20px; background: #ff6b6b; border: 3px solid white; border-radius: 50%; box-shadow: 0 2px 5px rgba(0,0,0,0.3);"></div>',
                iconSize: [20, 20],
                iconAnchor: [10, 10]
            });
            
            window.searchMarker = L.marker([result.lat, result.lng], { icon: icon })
                .addTo(rootMap)
                .bindPopup(result.display_name)
                .openPopup();
        });
    };
}

// Map click handler for location selection (for forms)
var locationSelectMarker = null;
var locationSelectCallback = null;

function enableLocationSelection(callback) {
    locationSelectCallback = callback;
    
    if (!rootMap) return;
    
    // Change cursor
    rootMap.getContainer().style.cursor = 'crosshair';
    
    // Add click handler
    rootMap.on('click', handleMapClickForSelection);
}

function disableLocationSelection() {
    locationSelectCallback = null;
    if (rootMap) {
        rootMap.getContainer().style.cursor = '';
        rootMap.off('click', handleMapClickForSelection);
    }
    
    if (locationSelectMarker) {
        rootMap.removeLayer(locationSelectMarker);
        locationSelectMarker = null;
    }
}

function handleMapClickForSelection(e) {
    if (!locationSelectCallback) return;
    
    var lat = e.latlng.lat;
    var lng = e.latlng.lng;
    
    // Add/update marker
    if (!locationSelectMarker) {
        var icon = L.divIcon({
            className: 'location-select-marker',
            html: '<div style="width: 20px; height: 20px; background: #28a745; border: 3px solid white; border-radius: 50%; box-shadow: 0 2px 5px rgba(0,0,0,0.3);"></div>',
            iconSize: [20, 20],
            iconAnchor: [10, 10]
        });
        locationSelectMarker = L.marker([lat, lng], { 
            icon: icon,
            draggable: true
        }).addTo(rootMap);
        
        // Handle drag
        locationSelectMarker.on('dragend', function(e) {
            var pos = e.target.getLatLng();
            reverseGeocodeAndCallback(pos.lat, pos.lng);
        });
    } else {
        locationSelectMarker.setLatLng([lat, lng]);
    }
    
    // Reverse geocode and callback
    reverseGeocodeAndCallback(lat, lng);
}

function reverseGeocodeAndCallback(lat, lng) {
    reverseGeocode(lat, lng, function(err, address) {
        if (locationSelectCallback) {
            locationSelectCallback({
                lat: lat,
                lng: lng,
                address: address || ''
            });
        }
    });
}

// Initialize map when DOM is ready
$(document).ready(function() {
    if (typeof L !== 'undefined') {
        initLeafletMap();
        
        // Add search control after map is initialized (GPS control removed)
        setTimeout(function() {
            addSearchControl();
        }, 100);
    } else {
        console.error('Leaflet library not loaded');
    }
});

