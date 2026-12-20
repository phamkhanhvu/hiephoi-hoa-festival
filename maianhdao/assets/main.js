// Bootstrap 5 Modal Helper (replaces jQuery .modal())
// Usage: $('#modalId').modal('show') -> showBootstrapModal('#modalId')
//        $('#modalId').modal('hide') -> hideBootstrapModal('#modalId')
function showBootstrapModal(selector) {
    var element = typeof selector === 'string' ? document.querySelector(selector) : selector;
    if (element && typeof bootstrap !== 'undefined') {
        var modal = bootstrap.Modal.getOrCreateInstance(element);
        modal.show();
    }
}

function hideBootstrapModal(selector) {
    var element = typeof selector === 'string' ? document.querySelector(selector) : selector;
    if (element && typeof bootstrap !== 'undefined') {
        var modal = bootstrap.Modal.getInstance(element);
        if (modal) {
            modal.hide();
        }
    }
}

// jQuery plugin compatibility (for backward compatibility)
// This allows existing code using $('#modal').modal('show') to work with Bootstrap 5
(function() {
    var modalPluginInitialized = false;
    
    function initModalPlugin() {
        // Only initialize once
        if (modalPluginInitialized) return;
        
        // Check if both jQuery and Bootstrap are available
        if (typeof $ !== 'undefined' && typeof bootstrap !== 'undefined') {
            $.fn.modal = function(action) {
                if (!this.length) return this;
                
                var element = this[0];
                if (!element) return this;
                
                if (action === 'show') {
                    showBootstrapModal(element);
                } else if (action === 'hide') {
                    hideBootstrapModal(element);
                }
                return this;
            };
            modalPluginInitialized = true;
        } else if (typeof $ !== 'undefined') {
            // jQuery loaded but Bootstrap not yet, try again later
            setTimeout(initModalPlugin, 50);
        }
    }
    
    // Try to initialize immediately
    initModalPlugin();
    
    // Also try when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initModalPlugin);
    } else {
        setTimeout(initModalPlugin, 100);
    }
    
    // Also try when window loads (Bootstrap might load late)
    window.addEventListener('load', initModalPlugin);
})();

// Goong Map code removed - using Leaflet.js instead (see map-leaflet.js)
// Map initialization, markers, and clustering are handled in map-leaflet.js
// Filter locations by map bounds (for Leaflet)
var filterLocationsByMapBounds = function() {
    if (!allRequestsCache || allRequestsCache.length === 0) {
        return [];
    }
    
    if (!rootMap) {
        return allRequestsCache;
    }
    
    var bounds = rootMap.getBounds();
    var sw = bounds.getSouthWest();
    var ne = bounds.getNorthEast();
    
    return allRequestsCache.filter(function(location) {
        // Check if location has coordinates
        if (!location.coordinate_lat || !location.coordinate_long) {
            return false;
        }
        
        // Check if location is within bounds
        var lat = parseFloat(location.coordinate_lat);
        var lng = parseFloat(location.coordinate_long);
        
        return lat >= sw.lat && lat <= ne.lat && lng >= sw.lng && lng <= ne.lng;
    });
}

// Filter locations phía client từ cache theo flower_status
var filterLocationsFromCache = function() {
    if (!allRequestsCache || !allRequestsCache.length) {
        return [];
    }
    
    var filteredLocations = allRequestsCache.filter(function(location) {
        // Filter theo flower_status nếu có trong mainFilter
        if (mainFilter.flower_status && mainFilter.flower_status.length > 0) {
            // Check both flower_status_id and flower_status.id
            var statusId = location.flower_status_id || (location.flower_status ? location.flower_status.id : null);
            if (!statusId || mainFilter.flower_status.indexOf(statusId) === -1) {
                return false;
            }
        }
        
        return true;
    });
    
    return filteredLocations;
}

// Hàm filter chính (gộp onFilter và onFilterMobile)
var onFilter = function (isMobile) {
    var filters = isMobile ? $("#filterFormMobile").serializeArray() : $("#filterForm").serializeArray();
    
    $.request('AppHelper::onFilter', {
        data: {
            mainFilter: mainFilter,
            filters: filters
        },
        success: function (data) {
            if (data.success) {
                console.log('Filter success, data:', data);
                
                // Lưu cache locations trước (cần cho filterLocationsByMapBounds)
                if (data.locations) {
                    allRequestsCache = data.locations; // Keep variable name for compatibility
                    console.log('Cached locations:', allRequestsCache.length);
                }
                
                // Update map markers using Leaflet
                if (typeof updateMapMarkers === 'function' && data.results) {
                    console.log('Updating map markers with results:', Object.keys(data.results));
                    updateMapMarkers(data.results);
                } else {
                    console.warn('updateMapMarkers function not found or no results');
                }
                
                // Render danh sách - hiển thị tất cả nếu không có auto update, hoặc filter theo bounds nếu có
                var visibleLocations = [];
                if ($('#autoUpdateMapCheckbox').is(':checked') && rootMap) {
                    visibleLocations = filterLocationsByMapBounds();
                } else {
                    // Hiển thị tất cả locations (filter theo flower_status nếu có)
                    visibleLocations = filterLocationsFromCache();
                }
                
                console.log('Rendering location list, count:', visibleLocations.length);
                renderLocationList(visibleLocations);
                
                // Đóng drawers
                $('#sidebar').removeClass('active');
                $('#mobileFilterDrawer').removeClass('active');
                
                // Mở lại list drawer nếu đã mở trước đó
                if (listDrawerWasOpenBeforeFilter) {
                    $('#listDrawer').addClass('active');
                    listDrawerWasOpenBeforeFilter = false;
                }
            } else {
                console.error('Filter failed:', data);
            }
        },
        error: function(jqXHR, textStatus, errorThrown) {
            console.error('Filter error:', textStatus, errorThrown);
        }
    })
}
// Goong Map 'load' event removed - Leaflet map initialization is in map-leaflet.js
// Initial data load is handled in map-leaflet.js initializeMapControls()

// Update danh sách khi map di chuyển hoặc zoom (Leaflet)
if (typeof rootMap !== 'undefined' && rootMap) {
rootMap.on('moveend', function() {
    // Chỉ cập nhật nếu checkbox được bật
        if ($('#autoUpdateMapCheckbox').is(':checked') && allRequestsCache && allRequestsCache.length > 0) {
            var visibleLocations = filterLocationsByMapBounds();
            renderLocationList(visibleLocations);
    }
});

rootMap.on('zoomend', function() {
    // Chỉ cập nhật nếu checkbox được bật
        if ($('#autoUpdateMapCheckbox').is(':checked') && allRequestsCache && allRequestsCache.length > 0) {
            var visibleLocations = filterLocationsByMapBounds();
            renderLocationList(visibleLocations);
        }
    });
}
// Goong Geocoder removed - using self-hosted OSM search and Nominatim (see map-leaflet.js)

$(document).ready(function () {
    // Sidebar toggle for advanced filter (keep for backward compatibility)
    $('.sidebarToggle').on('click', function () {
        $('#sidebar').removeClass('active');
        // Mở lại list drawer nếu đã mở trước đó
        if (listDrawerWasOpenBeforeFilter) {
            $('#listDrawer').addClass('active');
            listDrawerWasOpenBeforeFilter = false;
        }
    });
    
    // Search results visibility
    $(window).click(function (event) {
        if (!$(event.target).is(".search-wapper") && $(event.target).parents(".search-wapper").length == 0) {
            $('.search-results').removeClass("active");
        } else {
            if ($(event.target).is(".search-wapper")) {
                $(event.target).find('.search-results').addClass("active");
            } else {
                $(event.target).parents(".search-wapper").find('.search-results').addClass("active");
            }
        }
    });
    
    // Current location button - handled by Leaflet GPS control
    // Function moved to map-leaflet.js
});
var filterSelectAll = function (that) {
    var cbs = $(that).parents("ul.collapse").find('input[type="checkbox"]');
    for (var i = 0; i < cbs.length; i++) {
        cbs[i].checked = that.checked;
    }
}
var filterCheckCheckBoxAll = function (that) {
    var cbs = $(that).parents("ul.collapse").find('input[type="checkbox"]');
    var count = 0;
    for (var i = 1; i < cbs.length; i++) {
        if (cbs[i].checked) count++;
    }
    if (count >= cbs.length - 1) {
        cbs[0].checked = true;
    } else {
        cbs[0].checked = false;
    }
}
var resetAdvancedFilter = function (isMobile) {
    // Uncheck all checkboxes in the filter form
    var formId = isMobile ? '#filterFormMobile' : '#filterForm';
    $(formId + ' input[type="checkbox"]').prop('checked', false);
    
    // Trigger filter
    onFilter(isMobile);
    
    // Close advanced filter
    if (isMobile) {
        // Close mobile drawer
        $('#mobileFilterDrawer').removeClass('active');
    } else {
        // Close desktop sidebar
        $('#sidebar').removeClass('active');
    }
}
// Modal map functions for Leaflet
var modalMap = null;
var modalMapMarker = null;

var setModalAddress = function (address, lat, lng) {
    $("#modalMap").parent().parent().find(".search-wapper").find('input[name="address"]').val(address);
    $("#modalMap").parent().parent().find(".search-wapper").find('input[name="coordinate_lat"]').val(lat);
    $("#modalMap").parent().parent().find(".search-wapper").find('input[name="coordinate_long"]').val(long);
}
var getMapModalByGeoCode = function (lat, lng) {
    // Use reverse geocoding with Nominatim
    if (typeof reverseGeocode === 'function') {
        reverseGeocode(lat, lng, function(err, address) {
            if (!err && address) {
                if (modalMap) {
                    modalMap.setView([lat, lng], 15);
                }
                setModalAddress(address, lat, lng);
                setModalMapMarker(lat, lng);
            } else {
                // Still set coordinates even if geocoding fails
                setModalAddress('', lat, lng);
                setModalMapMarker(lat, lng);
            }
        });
    } else {
        // Fallback: just set coordinates
        if (modalMap) {
            modalMap.setView([lat, lng], 15);
        }
        setModalAddress('', lat, lng);
        setModalMapMarker(lat, lng);
    }
}
var setModalCurrentLocation = function () {
    if (!navigator.geolocation) {
        toastr.error(transMessages.geolocation);
    } else {
        navigator.geolocation.getCurrentPosition(function (position) {
            getMapModalByGeoCode(position.coords.latitude, position.coords.longitude);
        });
    }
}
var setModalMap = function (lat, lng, zoom, maxZoom) {
    $("#modalMap").css({ 'height': '300px' });
    $("#modalMap").parent().find(".d-none").removeClass('d-none');
    
    // Initialize Leaflet map if not exists
    if (!modalMap) {
        modalMap = L.map('modalMap', {
            center: [lat || MapSettings.defaultCenter[0], lng || MapSettings.defaultCenter[1]],
            zoom: zoom || 13,
            maxZoom: maxZoom || 18
        });
        
        // Add OpenStreetMap tile layer
        L.tileLayer('/tiles/{z}/{x}/{y}.png', {
            attribution: '',
            maxZoom: 8,
            tileSize: 256,
            zoomOffset: 0
        }).addTo(modalMap);
        
        // Add zoom controls
        L.control.zoom({
            position: 'bottomright'
        }).addTo(modalMap);
        
        // Handle map click
    modalMap.on('click', function (e) {
            getMapModalByGeoCode(e.latlng.lat, e.latlng.lng);
        });
    } else {
        modalMap.setView([lat || MapSettings.defaultCenter[0], lng || MapSettings.defaultCenter[1]], zoom || 13);
    }
}

var setModalMapMarker = function (lat, lng) {
    if (!modalMap) return;
    
    var icon = L.divIcon({
        className: 'modal-location-marker',
        html: '<div style="width: 20px; height: 20px; background: #28a745; border: 3px solid white; border-radius: 50%; box-shadow: 0 2px 5px rgba(0,0,0,0.3);"></div>',
        iconSize: [20, 20],
        iconAnchor: [10, 10]
    });
    
    if (!modalMapMarker) {
        modalMapMarker = L.marker([lat, lng], { 
            icon: icon,
            draggable: true
        }).addTo(modalMap);
        
        // Handle drag
        modalMapMarker.on('dragend', function(e) {
            var pos = e.target.getLatLng();
            getMapModalByGeoCode(pos.lat, pos.lng);
        });
    } else {
        modalMapMarker.setLatLng([lat, lng]);
    }
}
// Change place from data attributes (safe, XSS-protected)
function changePlaceFromData(element) {
    if (!element) return;
    
    var $el = $(element);
    var lat = parseFloat($el.data('lat'));
    var lng = parseFloat($el.data('lng'));
    var name = $el.data('name') || '';
    var isModal = $el.data('is-modal') === 'true' || $el.data('is-modal') === true;
    
    if (isNaN(lat) || isNaN(lng)) {
        console.error('Invalid coordinates:', lat, lng);
        return;
    }
    
    // Close search results
    $el.parents(".search-wapper").find(".search-results").removeClass("active");
    
    // Check if it's submit form
    var isSubmitForm = $el.parents(".search-wapper").closest("#submitModal").length > 0;
    
    if (isSubmitForm) {
        // Handle submit form
        $('#submit_address').val(name);
        $('#submit_coordinate_lat').val(lat);
        $('#submit_coordinate_long').val(lng);
        
        // Update submit map if exists
        if (typeof submitMap !== 'undefined' && submitMap) {
            submitMap.setView([lat, lng], 15);
            if (typeof setSubmitMapMarker === 'function') {
                setSubmitMapMarker(lat, lng);
            }
        }
    } else {
        // Use existing changePlace function
        changePlace(element, { lat: lat, lng: lng, display_name: name }, isModal);
    }
}

var changePlace = function (that, result, isModal) {
    $(that).parents(".search-wapper").find(".search-results").removeClass("active");
    if (event) {
    event.preventDefault();
    event.stopPropagation();
    }
    
    // Handle both old format (placeid, name) and new format (result object)
    var lat, lng, name;
    if (typeof result === 'object' && result.lat && result.lng) {
        lat = result.lat;
        lng = result.lng;
        name = result.display_name || result.name || '';
    } else {
        // Old format - should not happen but handle gracefully
        console.warn('changePlace called with old format');
        return;
    }
    
    $(that).parents(".search-wapper").find("input").val(name);
    
            if (isModal) {
        $(that).parents(".search-wapper").find('input[name="coordinate_lat"]').val(lat);
        $(that).parents(".search-wapper").find('input[name="coordinate_long"]').val(lng);
                if (!modalMap) {
            setModalMap(lat, lng, 15, 18);
                } else {
            modalMap.setView([lat, lng], 15);
                }
        setModalMapMarker(lat, lng);
        setModalAddress(name, lat, lng);
            } else {
        if (rootMap) {
            rootMap.setView([lat, lng], 15);
        }
        if (typeof setRootMapMarker === 'function') {
            setRootMapMarker(lat, lng);
        }
        // Use searchLocationOnMap if available
        if (typeof searchLocationOnMap === 'function') {
            // Already handled by setView above
        }
    }
}
var searchLocation = function (that) {
    var query = $(that).val();
    if (!query || query.trim() === '') {
        $(that).parents(".search-wapper").find(".search-results").html('').removeClass("active");
        return;
    }
    
    // Use Nominatim geocoding
    if (typeof geocodeAddress === 'function') {
        geocodeAddress(query, function(err, results) {
            if (err || !results || results.length === 0) {
                $(that).parents(".search-wapper").find(".search-results").html('<li class="list-group-item">Không tìm thấy kết quả</li>').addClass("active");
                return;
            }
            
            // Ensure escapeHtml function exists
            if (typeof escapeHtml === 'undefined') {
                window.escapeHtml = function(text) {
                    if (!text) return '';
                    var map = {
                        '&': '&amp;',
                        '<': '&lt;',
                        '>': '&gt;',
                        '"': '&quot;',
                        "'": '&#039;'
                    };
                    return String(text).replace(/[&<>"']/g, function(m) { return map[m]; });
                };
            }
            
            var html = '<div class="list-group">';
            results.forEach(function(result) {
                var isModal = $(that).parents(".search-wapper").closest("#requestModal").length > 0 || $(that).parents(".search-wapper").is(".is-modal");
                var resultData = {
                    lat: parseFloat(result.lat),
                    lng: parseFloat(result.lng),
                    display_name: result.display_name || ''
                };
                // Use data attribute instead of inline onclick to avoid XSS
                html += '<a href="javascript:void(0)" class="list-group-item list-group-item-action cursor-pointer px-2 py-1" ';
                html += 'data-lat="' + escapeHtml(String(resultData.lat)) + '" ';
                html += 'data-lng="' + escapeHtml(String(resultData.lng)) + '" ';
                html += 'data-name="' + escapeHtml(resultData.display_name) + '" ';
                html += 'data-is-modal="' + (isModal ? 'true' : 'false') + '" ';
                html += 'onclick="changePlaceFromData(this)">';
                html += '<div class="search-results-title font-weight-bold">' + escapeHtml(resultData.display_name.split(',')[0]) + '</div>';
                if (resultData.display_name.split(',').length > 1) {
                    html += '<div class="search-results-secondary">' + escapeHtml(resultData.display_name.split(',').slice(1).join(',').trim()) + '</div>';
                }
                html += '</a>';
            });
            html += '</div>';
            $(that).parents(".search-wapper").find(".search-results").html(html).addClass("active");
        });
    } else {
        // Fallback: show error
        $(that).parents(".search-wapper").find(".search-results").html('<li class="list-group-item">Lỗi: Geocoding function không khả dụng</li>').addClass("active");
    }
    
    // Old Goong code (commented out):
    /*
    // Goong Place AutoComplete removed - using self-hosted OSM search and Nominatim (see map-leaflet.js geocodeAddress function)
    // This code is commented out and replaced with OSM-based search
    /*
    $.get(OLD_GOONG_URL + "Place/AutoComplete?api_key=" + OLD_API_KEY + "&location=" + (rootMap ? rootMap.getCenter().lat : MapSettings.defaultCenter[0]) + "," + (rootMap ? rootMap.getCenter().lng : MapSettings.defaultCenter[1]) + "&input=" + query, function (data) {
        var html = "";
        if (data.status == "OK") {
            html = `<div class="list-group">`;
            for (var i = 0; i < data.predictions.length; i++) {
                html = html + `<a onclick="changePlace(this, '` + data.predictions[i].place_id + `', '` + data.predictions[i].description + `', ` + ($(that).parents(".search-wapper").is(".is-modal") ? true : false) + `)" href="javascript:void(0)" class="list-group-item list-group-item-action cursor-pointer px-2 py-1">`
                html = html + `<div class="search-results-title font-weight-bold">` + data.predictions[i].structured_formatting.main_text + `</div>`;
                html = html + `<div class="search-results-secondary">` + data.predictions[i].structured_formatting.secondary_text + `</div>`;
                html = html + `</div>`;
                html = html + `</a>`;
            }
            html = html + `</div>`;
        }
        $(that).parents(".search-wapper").find(".search-results").html(html);
        if (html) {
            $(that).parents(".search-wapper").find(".search-results").addClass("active");
        }
    });
    */
}
// showLocationDetail is defined in map-leaflet.js
// This function is kept for backward compatibility but should use showLocationDetail from map-leaflet.js
var searchLocationTimeout;
var onSearchLocation = function (that) {
    if (searchLocationTimeout) clearTimeout(searchLocationTimeout);
    // Always use geocoding search (no phone search for cherry blossom locations)
    searchLocationTimeout = setTimeout(function () {
        searchLocation(that);
    }, 500);
}
var openImageModal = function (image) {
    $("#imageModal").find("img").attr("src", image);
    showBootstrapModal('#imageModal');
}
var closeImageModal = function () {
    hideBootstrapModal('#imageModal');
}
var changeMainFilter = function (that, flowerStatusId) {
    // Initialize flower_status array if not exists
    if (!mainFilter.flower_status) {
        mainFilter.flower_status = [];
    }
    
    // Toggle flower_status_id in array
    var index = mainFilter.flower_status.indexOf(flowerStatusId);
    if (index === -1) {
        mainFilter.flower_status.push(flowerStatusId);
        $(that).removeClass("unactive");
    } else {
        mainFilter.flower_status.splice(index, 1);
        $(that).addClass("unactive");
    }
    
    // Nếu đã có cache, filter nhanh từ cache
    if (allRequestsCache.length > 0) {
        var visibleLocations = filterLocationsByMapBounds();
        renderLocationList(visibleLocations);
    }
    
    // Luôn gọi onFilter để đồng bộ map (markers)
    onFilter();
    
    // Mở list drawer nếu chưa mở (desktop)
    if ($(window).width() >= 768 && !$('#listDrawer').hasClass('active')) {
        $('#listDrawer').addClass('active');
    }
}

// Render filter buttons state based on mainFilter object (for flower status)
var renderMainFilterButtons = function() {
    // This function is now handled by the filter form checkboxes
    // Flower status filters are rendered dynamically from flowerStatuses data
    // No need to manually update buttons here
}

// ========== NEW UI INTERACTIONS ==========

// State tracking: Lưu trạng thái list drawer trước khi mở filter
var listDrawerWasOpenBeforeFilter = false;

// Cache toàn bộ requests data để filter phía client
var allRequestsCache = [];

// Desktop: Open list drawer by default on page load
$(document).ready(function() {
    // Check if desktop
    if ($(window).width() >= 768) {
        $('#listDrawer').addClass('active');
    }
    
    // Render filter buttons state based on mainFilter
    renderMainFilterButtons();
    
    // Re-render filter buttons after AJAX updates (e.g., after statistics partial update)
    $(document).on('ajaxUpdate', function(event, context, data, textStatus, jqXHR) {
        // Check if statistics element was updated
        if (context && context.update && typeof context.update === 'object') {
            // Check if statisticsElement was in the update targets
            if (context.update['statistics'] || $('#statisticsElement').length) {
                // Re-render filter buttons after a short delay to ensure DOM is updated
                setTimeout(function() {
                    renderMainFilterButtons();
                }, 100);
            }
        }
    });
    
    // Lắng nghe sự kiện thay đổi checkbox auto update
    $('#autoUpdateMapCheckbox').on('change', function() {
        if (allRequestsCache.length > 0) {
            if ($(this).is(':checked')) {
                // Khi bật: cập nhật danh sách theo viewport hiện tại
                var visibleLocations = filterLocationsByMapBounds();
                renderLocationList(visibleLocations);
            } else {
                // Khi tắt: hiển thị toàn bộ danh sách (không filter theo bounds)
                var allFilteredLocations = filterLocationsFromCache();
                renderLocationList(allFilteredLocations);
            }
        }
    });
});

// Filter locations theo map viewport (Leaflet)
var filterLocationsByMapBounds = function() {
    if (!allRequestsCache || !allRequestsCache.length) {
        return [];
    }
    
    if (!rootMap) {
        console.warn('rootMap not initialized, returning all locations');
        return filterLocationsFromCache();
    }
    
    // Lấy bounds của map hiện tại (Leaflet)
    var bounds = rootMap.getBounds();
    
    // Filter locations trong bounds
    var visibleLocations = allRequestsCache.filter(function(location) {
        // Filter theo flower_status nếu có
        if (mainFilter.flower_status && mainFilter.flower_status.length > 0) {
            // Check both flower_status_id and flower_status.id
            var statusId = location.flower_status_id || (location.flower_status ? location.flower_status.id : null);
            if (!statusId || mainFilter.flower_status.indexOf(statusId) === -1) {
                return false;
            }
        }
        
        // Kiểm tra nếu location có tọa độ và nằm trong bounds
        if (location.coordinate_lat && location.coordinate_long) {
            var lat = parseFloat(location.coordinate_lat);
            var lng = parseFloat(location.coordinate_long);
            if (isNaN(lat) || isNaN(lng)) {
                return false;
            }
            return bounds.contains([lat, lng]); // Leaflet uses [lat, lng]
        }
        
        return false;
    });
    
    // Sắp xếp theo thời gian (mới nhất trước)
    visibleLocations.sort(function(a, b) {
        var dateA = a.created_at ? new Date(a.created_at) : new Date(0);
        var dateB = b.created_at ? new Date(b.created_at) : new Date(0);
        return dateB - dateA;
    });
    
    return visibleLocations;
}

// Render location list (updated from renderRequestList)
var renderLocationList = function(locations) {
    if (!locations || locations.length === 0) {
        $('#listDrawerBody').html('<div class="text-center text-muted py-5"><i class="fa fa-inbox fa-3x mb-3"></i><p>' + (transMessages.noLocations || 'Không có điểm nào') + '</p></div>');
        return;
    }
    
    var html = '<div class="request-list">';
    locations.forEach(function(location) {
        var imageHtml = '';
        if (location.image) {
            imageHtml = '<div class="request-item-image me-2" style="width: 80px; height: 80px; background: url(\'' + location.image + '\'); background-size: cover; background-position: center; border-radius: 4px;"></div>';
        } else {
            imageHtml = '<div class="request-item-image me-2" style="width: 80px; height: 80px; background: #f0f0f0; border-radius: 4px; display: flex; align-items: center; justify-content: center;"><i class="fa fa-image text-muted"></i></div>';
        }
        
        var statusColor = location.flower_status ? location.flower_status.color : '#3388ff';
        var statusName = location.flower_status ? location.flower_status.name : 'Chưa xác định';
        
        // Use data attributes for clean code (no inline handlers)
        var locationId = location.id;
        var dataAttrs = 'data-location-id="' + locationId + '"';
        if (location.coordinate_lat && location.coordinate_long) {
            var lat = parseFloat(location.coordinate_lat);
            var lng = parseFloat(location.coordinate_long);
            if (!isNaN(lat) && !isNaN(lng)) {
                dataAttrs += ' data-location-lat="' + lat + '" data-location-lng="' + lng + '"';
            }
        }
        
        // Build SVG icon for flower status
        var statusIconHtml = '<svg width="16" height="16" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" style="flex-shrink: 0; color: ' + statusColor + ';">';
        statusIconHtml += '<g fill="currentColor">';
        statusIconHtml += '<path d="M36.1 2C35.7 3.9 34 5.4 32 5.4c-2 0-3.7-1.5-4.1-3.4c-3.1 1.7-5.3 5.6-5.3 12.3c0 9.3 9.4 20.5 9.4 20.5s9.4-11.2 9.4-20.5c0-6.7-2.2-10.6-5.3-12.3"></path>';
        statusIconHtml += '<path d="M62 24.3c-1.9.4-3.8-.5-4.7-2.4c-.9-1.9-.4-4.1 1.1-5.4c-2.8-2.2-7.1-2.5-12.9.4c-8 4.2-13.5 17.9-13.5 17.9s13.7 4 21.7-.1c5.8-2.9 8.2-6.7 8.3-10.4"></path>';
        statusIconHtml += '<path d="M2 24.3c1.9.4 3.8-.5 4.7-2.4c.9-1.9.4-4.1-1.1-5.4c2.8-2.2 7.1-2.5 12.9.4C26.5 21 32 34.7 32 34.7s-13.7 4-21.7-.1C4.5 31.8 2.1 28 2 24.3"></path>';
        statusIconHtml += '<path d="M46.5 61.9c-.7-1.9-.1-4 1.5-5.2c1.6-1.2 3.8-1 5.2.3c1.6-3.3 1.3-7.8-2.3-13.3C45.8 36.1 32 32.5 32 32.5S30.3 47.3 35.4 55c3.6 5.5 7.6 7.4 11.1 6.9"></path>';
        statusIconHtml += '<path d="M17.5 61.9c.7-1.9.1-4-1.5-5.2c-1.6-1.2-3.8-1-5.2.3c-1.6-3.3-1.3-7.8 2.3-13.3C18.2 36.1 32 32.5 32 32.5s1.7 14.8-3.4 22.5c-3.6 5.5-7.6 7.4-11.1 6.9"></path>';
        statusIconHtml += '</g>';
        statusIconHtml += '<g fill="currentColor">';
        statusIconHtml += '<path d="M35.6 5.7c-.4 1.7-1.9 3-3.6 3s-3.2-1.3-3.6-3c-2.7 1.5-4.6 4.9-4.6 10.8c0 8.2 8.3 18 8.3 18s8.3-9.8 8.3-18c-.1-5.9-2-9.3-4.8-10.8"></path>';
        statusIconHtml += '<path d="M58.3 25.3c-1.6.4-3.4-.4-4.1-2.1c-.8-1.7-.3-3.6 1-4.7c-2.5-1.9-6.3-2.2-11.3.3C36.8 22.4 32 34.4 32 34.4s12 3.5 19.1-.1c5-2.5 7.1-5.8 7.2-9"></path>';
        statusIconHtml += '<path d="M5.7 25.3c1.6.4 3.4-.4 4.1-2.1c.8-1.7.3-3.6-1-4.7c2.5-1.9 6.3-2.2 11.3.3c7 3.6 11.9 15.6 11.9 15.6s-12 3.5-19.1-.1c-5-2.5-7.1-5.8-7.2-9"></path>';
        statusIconHtml += '<path d="M44.7 58.3c-.6-1.6-.1-3.6 1.4-4.6s3.3-.9 4.6.3c1.4-2.9 1.1-6.8-2-11.6c-4.6-6.8-16.7-10-16.7-10s-1.5 13 3 19.7c3.2 4.9 6.6 6.6 9.7 6.2"></path>';
        statusIconHtml += '<path d="M19.3 58.3c.6-1.6.1-3.6-1.4-4.6s-3.3-.9-4.6.3c-1.4-2.9-1.1-6.8 2-11.6c4.5-6.7 16.6-9.9 16.6-9.9s1.5 13-3 19.7c-3.1 4.8-6.5 6.5-9.6 6.1"></path>';
        statusIconHtml += '</g>';
        statusIconHtml += '<g fill="#ffffff" opacity="0.3">';
        statusIconHtml += '<path d="M28.7 40.9l-1.2-.6l7.8-17.2l1.2.6z"></path>';
        statusIconHtml += '<path d="M37.5 23.3c0 .9-.6 1.7-1.5 1.7s-1.6-.7-1.7-1.6c0-.9.6-1.7 1.5-1.7s1.6.7 1.7 1.6"></path>';
        statusIconHtml += '<path d="M29.7 40.5c0 .9-.6 1.7-1.5 1.7s-1.6-.7-1.7-1.6c0-.9.6-1.7 1.5-1.7s1.7.7 1.7 1.6"></path>';
        statusIconHtml += '<path d="M23.9 36.4l-.5-1.3l16.7-7.5l.5 1.3z"></path>';
        statusIconHtml += '<path d="M41.9 28.3c-.1.9-.8 1.6-1.7 1.5c-.9-.1-1.5-.9-1.5-1.8c.1-.9.8-1.6 1.7-1.5c.9.1 1.6.9 1.5 1.8"></path>';
        statusIconHtml += '<path d="M25.3 35.9c-.1.9-.8 1.6-1.7 1.5c-.9-.1-1.5-.9-1.5-1.8c.1-.9.8-1.6 1.7-1.5s1.5.9 1.5 1.8"></path>';
        statusIconHtml += '<path d="M39.9 36.7l-16.4-8.1l.6-1.3l16.4 8.1z"></path>';
        statusIconHtml += '<path d="M40.3 37.7c-.9 0-1.6-.7-1.7-1.6c0-.9.6-1.7 1.5-1.7s1.6.7 1.7 1.6c.1.9-.6 1.7-1.5 1.7"></path>';
        statusIconHtml += '<path d="M23.9 29.6c-.9 0-1.6-.7-1.7-1.6c0-.9.6-1.7 1.5-1.7s1.6.7 1.7 1.6c0 .9-.7 1.7-1.5 1.7"></path>';
        statusIconHtml += '<path d="M35 41l-7.2-17.4L29 23l7.2 17.4z"></path>';
        statusIconHtml += '<path d="M35.5 42.4c-.9-.1-1.5-.9-1.5-1.8c.1-.9.8-1.6 1.7-1.5c.9.1 1.5.9 1.5 1.8c-.1.9-.8 1.6-1.7 1.5"></path>';
        statusIconHtml += '<path d="M28.3 24.9c-.9-.1-1.5-.9-1.5-1.8s.8-1.6 1.7-1.5s1.5.9 1.5 1.8c-.1.9-.9 1.6-1.7 1.5"></path>';
        statusIconHtml += '<ellipse cx="32" cy="32" rx="3.4" ry="3.5"></ellipse>';
        statusIconHtml += '</g>';
        statusIconHtml += '</svg>';
        
        // Use bloom_status_text if available, otherwise fallback to time_ago
        var statusText = location.bloom_status_text || location.time_ago || '';
        
        html += '<div class="request-item location-item" style="cursor: pointer;" ' + dataAttrs + '>';
        html += '<div class="d-flex py-3 px-2 border-bottom bg-white mx-3 rounded-3 border mb-2">';
        html += imageHtml;
        html += '<div class="flex-1">';
        html += '<div class="d-flex align-items-center mb-1 justify-content-between">';
        html += '<div class="d-flex align-items-center" style="color: ' + statusColor + ';">';
        html += statusIconHtml;
        html += '<span class="ms-1" style="font-size: 0.875rem; font-weight: 500;">' + escapeHtml(statusName) + '</span>';
        html += '</div>';
        html += '<small class="text-muted">' + escapeHtml(statusText) + '</small>';
        html += '</div>';
        
        // if (location.show_to) {
        //     html += '<div class="mb-1"><small class="text-danger"><i class="fa fa-clock me-1"></i>Hiển thị đến: ' + location.show_to + '</small></div>';
        // }
        if(location.title){
            html += '<h6 class="mb-1">' + (location.title) + '</h6>';
        }
        if(location.address){
            html += '<p class="mb-1 text-muted small"><i class="fa fa-map-marker-alt me-1"></i>' + (location.address && location.address.length > 100 ? location.address.substring(0, 100) + '...' : (location.address || '')) + '</p>';
        }
        if (location.tree_count) {
            html += '<p class="mb-1 text-muted small"><i class="fa fa-tree me-1"></i>' + location.tree_count + ' cây</p>';
        }
        html += '</div></div></div>';
    });
    html += '</div>';
    
    $('#listDrawerBody').html(html);
    
    // Attach event listeners using event delegation (clean code, no inline handlers)
    attachLocationItemHandlers();
}

// Attach event handlers for location items (clean code approach)
function attachLocationItemHandlers() {
    // Remove existing handlers to prevent duplicates
    $('#listDrawerBody').off('click', '.location-item');
    
    // Use event delegation for better performance
    $('#listDrawerBody').on('click', '.location-item', function(e) {
        e.stopPropagation();
        
        var $item = $(this);
        var locationId = parseInt($item.data('location-id'));
        var lat = parseFloat($item.data('location-lat'));
        var lng = parseFloat($item.data('location-lng'));
        
        if (!locationId) {
            console.error('Location ID not found');
            return;
        }
        
        // Find location in cache
        var location = null;
        if (typeof allRequestsCache !== 'undefined' && allRequestsCache) {
            location = allRequestsCache.find(function(l) {
                return l.id === locationId;
            });
        }
        
        if (!location) {
            console.error('Location not found in cache for ID:', locationId);
            return;
        }
        
        // Zoom to location if coordinates available
        if (!isNaN(lat) && !isNaN(lng) && typeof zoomToLocation === 'function') {
            zoomToLocation(lat, lng);
            // Show detail after zoom animation
            setTimeout(function() {
                if (typeof showLocationDetail === 'function') {
                    showLocationDetail(location);
                }
            }, 500);
        } else {
            // Show detail immediately if no zoom needed
            if (typeof showLocationDetail === 'function') {
                showLocationDetail(location);
            }
        }
    });
}

// Desktop: List Drawer Toggle
$('#listDrawerToggle').on('click', function() {
    var isOpening = !$('#listDrawer').hasClass('active');
    $('#listDrawer').toggleClass('active');
    $('#sidebar').removeClass('active'); // Đóng filter sidebar khi mở list drawer
    
    // Update list khi mở
    if (isOpening) {
        var visible = [];
        if (allRequestsCache && allRequestsCache.length > 0) {
            if ($('#autoUpdateMapCheckbox').is(':checked') && rootMap) {
                visible = filterLocationsByMapBounds();
            } else {
                visible = filterLocationsFromCache();
            }
        }
        renderLocationList(visible);
    }
});

$('#listDrawerClose').on('click', function() {
    $('#listDrawer').removeClass('active');
});

// Desktop: Volunteer Button (Modal)
$('#volunteerBtn').on('click', function() {
    // Không đóng list drawer, chỉ đóng các drawer khác
    $('#mobileInfoDrawer').removeClass('active');
    $('#mobileFilterDrawer').removeClass('active');
    $('#sidebar').removeClass('active');
    $('#volunteerModal').modal('show');
});

// Desktop: Feedback Button (Modal)
$('#feedbackBtn').on('click', function() {
    // Không đóng list drawer, chỉ đóng các drawer khác
    $('#mobileInfoDrawer').removeClass('active');
    $('#mobileFilterDrawer').removeClass('active');
    $('#sidebar').removeClass('active');
    $('#feedbackModal').modal('show');
});

// Desktop: Filter Toggle (Toggle between list drawer and filter sidebar)
$('#filterToggle').on('click', function() {
    // Lưu trạng thái list drawer trước khi ẩn
    listDrawerWasOpenBeforeFilter = $('#listDrawer').hasClass('active');
    
    // Ẩn list drawer, hiện advanced filter sidebar
    $('#listDrawer').removeClass('active');
    $('#sidebar').toggleClass('active');
    
    // Nếu đang mở sidebar, đóng sidebar mask khi click
    if ($('#sidebar').hasClass('active')) {
        $('.sidebar-mask').off('click').on('click', function() {
            $('#sidebar').removeClass('active');
            // Mở lại list drawer nếu đã mở trước đó
            if (listDrawerWasOpenBeforeFilter) {
                $('#listDrawer').addClass('active');
                listDrawerWasOpenBeforeFilter = false;
            }
        });
    }
});

// Mobile: List Drawer Toggle
$('#listDrawerToggleMobile').on('click', function() {
    var isOpening = !$('#listDrawer').hasClass('active');
    $('#listDrawer').toggleClass('active');
    $('#mobileInfoDrawer').removeClass('active');
    $('#mobileFilterDrawer').removeClass('active');
    $('#sidebar').removeClass('active');
    
    // Update list khi mở
    if (isOpening) {
        var visible = [];
        if (allRequestsCache && allRequestsCache.length > 0) {
            if ($('#autoUpdateMapCheckbox').is(':checked') && rootMap) {
                visible = filterLocationsByMapBounds();
            } else {
                visible = filterLocationsFromCache();
            }
        }
        renderLocationList(visible);
    }
});

// Mobile: Info Drawer Toggle
$('#mobileInfoDrawerToggle').on('click', function() {
    // Đóng tất cả drawer khác trước
    $('#listDrawer').removeClass('active');
    $('#mobileFilterDrawer').removeClass('active');
    $('#sidebar').removeClass('active');
    // Mở info drawer
    $('#mobileInfoDrawer').toggleClass('active');
});

$('#mobileInfoDrawerClose').on('click', function() {
    $('#mobileInfoDrawer').removeClass('active');
});

// Mobile: Volunteer Button
$('#volunteerBtnMobile').on('click', function() {
    $('#mobileInfoDrawer').removeClass('active');
    // Không đóng list drawer
    $('#volunteerModal').modal('show');
});

// Mobile: Feedback Button
$('#feedbackBtnMobile').on('click', function() {
    $('#mobileInfoDrawer').removeClass('active');
    // Không đóng list drawer
    $('#feedbackModal').modal('show');
});

// Mobile: Filter Toggle (Open mobile filter drawer)
$('#filterToggleMobile').on('click', function() {
    // Lưu trạng thái list drawer trước khi ẩn
    listDrawerWasOpenBeforeFilter = $('#listDrawer').hasClass('active');
    
    $('#listDrawer').removeClass('active');
    $('#mobileInfoDrawer').removeClass('active');
    $('#mobileFilterDrawer').toggleClass('active');
});

$('#mobileFilterDrawerClose').on('click', function() {
    $('#mobileFilterDrawer').removeClass('active');
    
    // Mở lại list drawer nếu đã mở trước đó
    if (listDrawerWasOpenBeforeFilter) {
        $('#listDrawer').addClass('active');
        listDrawerWasOpenBeforeFilter = false;
    }
});

// Close mobile info drawer when clicking static page links
$('#mobileInfoDrawer').on('click', '[data-request="SosHelper::onGetStaticPage"]', function() {
    $('#mobileInfoDrawer').removeClass('active');
});

// Map click - không đóng drawer
// User muốn drawer luôn mở để tiện xem danh sách khi tương tác với map

// Submit Volunteer Form
var submitVolunteerForm = function() {
    var form = $('#volunteerForm');
    if (form[0].checkValidity() === false) {
        form[0].reportValidity();
        return;
    }
    
    var formData = form.serializeArray();
    
    // TODO: Gửi data lên backend
    // $.request('SosHelper::onSubmitVolunteer', {
    //     data: { volunteer: formData },
    //     success: function(data) {
    //         if (data.success) {
    //             toastr.success('Đăng ký thành công! Chúng tôi sẽ liên hệ với bạn sớm.');
    //             $('#volunteerModal').modal('hide');
    //             form[0].reset();
    //         }
    //     }
    // });
    
    // Tạm thời: Thông báo thành công
    toastr.success('Cảm ơn bạn đã đăng ký! Chúng tôi sẽ liên hệ với bạn sớm.');
    $('#volunteerModal').modal('hide');
    form[0].reset();
};

// Submit Feedback Form
var submitFeedbackForm = function() {
    var form = $('#feedbackForm');
    if (form[0].checkValidity() === false) {
        form[0].reportValidity();
        return;
    }
    
    var formData = form.serializeArray();
    
    // TODO: Gửi data lên backend
    // $.request('SosHelper::onSubmitFeedback', {
    //     data: { feedback: formData },
    //     success: function(data) {
    //         if (data.success) {
    //             toastr.success('Phản ánh của bạn đã được gửi thành công!');
    //             $('#feedbackModal').modal('hide');
    //             form[0].reset();
    //         }
    //     }
    // });
    
    // Tạm thời: Thông báo thành công
    toastr.success('Phản ánh của bạn đã được gửi! Chúng tôi sẽ xem xét và phản hồi sớm.');
    $('#feedbackModal').modal('hide');
    form[0].reset();
};

// File input label update
$('.custom-file-input').on('change', function() {
    var fileName = $(this).val().split('\\').pop();
    $(this).siblings('.custom-file-label').addClass('selected').html(fileName);
});

// ========== MOBILE LIST DRAWER EXPAND/COLLAPSE ==========
(function() {
    var drawer = $('#listDrawer');
    var handle = $('#listDrawerHandle');
    var icon = $('#listDrawerHandleIcon');
    var text = $('#listDrawerHandleText');
    
    // Update icon và text dựa trên state
    function updateHandleUI() {
        if (drawer.hasClass('expanded')) {
            icon.removeClass('fa-chevron-up').addClass('fa-chevron-down');
            text.text('Thu gọn');
        } else {
            icon.removeClass('fa-chevron-down').addClass('fa-chevron-up');
            text.text('Mở rộng');
        }
    }
    
    // Click vào handle để toggle expand/collapse
    handle.on('click', function() {
        // Chỉ xử lý trên mobile
        if ($(window).width() >= 768) return;
        if (!drawer.hasClass('active')) return;
        
        drawer.toggleClass('expanded');
        updateHandleUI();
    });
    
    // Đặt lại state khi đóng drawer
    $('#listDrawerClose, #listDrawerToggle, #listDrawerToggleMobile').on('click', function() {
        setTimeout(function() {
            if (!drawer.hasClass('active')) {
                drawer.removeClass('expanded');
                updateHandleUI();
            }
        }, 300);
    });
    
    // Đặt lại UI khi mở drawer
    $('#listDrawerToggleMobile').on('click', function() {
        setTimeout(function() {
            updateHandleUI();
        }, 100);
    });
})();