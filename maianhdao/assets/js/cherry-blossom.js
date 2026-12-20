"use strict";

var CherryBlossom = function CherryBlossom(selector, options) {
  var _this = this;

  if (typeof selector === 'undefined') {
    throw new Error('No selector present. Define an element.');
  }

  this.el = document.querySelector(selector); // Defaults for the option object, which gets extended below.

  var defaults = {
    className: 'cherry-blossom',
    // Classname of the petal. This corresponds with the css.
    fallSpeed: 1,
    // Speed factor in which the petal falls.
    maxSize: 14,
    // The maximum size of the petal.
    minSize: 10,
    // The minimum size of the petal.
    delay: 300,
    // Delay between petals.
    gradientColorStart: 'rgba(255, 183, 197, 0.9)',
    // Gradient color start (rgba).
    gradientColorEnd: 'rgba(255, 197, 208, 0.9)',
    // Gradient color end (rgba).
    gradientColorDegree: 120 // Gradient degree angle.

  }; // Merge defaults with user options.

  var extend = function extend(originalObj, newObj) {
    Object.keys(originalObj).forEach(function (key) {
      if (newObj && Object.prototype.hasOwnProperty.call(newObj, key)) {
        var origin = originalObj;
        origin[key] = newObj[key];
      }
    });
    return originalObj;
  };

  this.settings = extend(defaults, options); // Create a fixed container for cherry-blossom petals to prevent scroll issues

  // Create a fixed overlay container if it doesn't exist
  var sakuraContainer = document.getElementById('cherry-blossom-container');
  if (!sakuraContainer) {
    sakuraContainer = document.createElement('div');
    sakuraContainer.id = 'cherry-blossom-container';
    sakuraContainer.style.position = 'fixed';
    sakuraContainer.style.top = '0';
    sakuraContainer.style.left = '0';
    sakuraContainer.style.width = '100%';
    sakuraContainer.style.height = '100%';
    sakuraContainer.style.overflow = 'hidden';
    sakuraContainer.style.pointerEvents = 'none';
    sakuraContainer.style.zIndex = '9999';
    document.body.appendChild(sakuraContainer);
  }
  
  // Use the fixed container instead of the original element
  this.el = sakuraContainer;
  this.el.style.overflowX = 'hidden';
  this.el.style.overflowY = 'hidden'; // Random array element

  function randomArrayElem(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  } // Random integer


  function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  } // Check for animation events.


  var prefixes = ['webkit', 'moz', 'MS', 'o', ''];

  function PrefixedEvent(element, type, callback) {
    for (var p = 0; p < prefixes.length; p += 1) {
      var animType = type;

      if (!prefixes[p]) {
        animType = type.toLowerCase();
      }

      element.addEventListener(prefixes[p] + animType, callback, false);
    }
  } // Check if the element is in the viewport.


  function elementInViewport(el) {
    var rect = el.getBoundingClientRect();
    var viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    var viewportWidth = window.innerWidth || document.documentElement.clientWidth;
    // Remove if completely out of viewport (below bottom or outside sides)
    return rect.bottom > 0 && rect.top < viewportHeight && rect.right > 0 && rect.left < viewportWidth;
  }

  this.createPetal = function () {
    // Schedule next petal creation if animation is still running
    if (_this.el.dataset.cherryBlossomAnimId) {
      setTimeout(function () {
        if (_this.el.dataset.cherryBlossomAnimId) {
          window.requestAnimationFrame(_this.createPetal);
        }
      }, _this.settings.delay);
    } // Name the animations. These have to match the animations in the CSS file.


    var animationNames = {
      blowAnimations: ['blow-soft-left', 'blow-medium-left', 'blow-soft-right', 'blow-medium-right'],
      swayAnimations: ['sway-0', 'sway-1', 'sway-2', 'sway-3', 'sway-4', 'sway-5', 'sway-6', 'sway-7', 'sway-8']
    }; // Get one random animation of each type and randomize fall time of the petals

    var blowAnimation = randomArrayElem(animationNames.blowAnimations);
    var swayAnimation = randomArrayElem(animationNames.swayAnimations);

    var viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    var viewportWidth = window.innerWidth || document.documentElement.clientWidth;
    var fallTime = (viewportHeight * 0.007 + Math.round(Math.random() * 5)) * _this.settings.fallSpeed; // Create animations

    var animationsArr = ["fall ".concat(fallTime, "s linear 0s 1"), "".concat(blowAnimation, " ").concat((fallTime > 30 ? fallTime : 30) - 20 + randomInt(0, 20), "s linear 0s infinite"), "".concat(swayAnimation, " ").concat(randomInt(2, 4), "s linear 0s infinite")];
    var animations = animationsArr.join(', '); // Create petal and give it a random size.

    var petal = document.createElement('div');
    petal.classList.add(_this.settings.className);
    var height = randomInt(_this.settings.minSize, _this.settings.maxSize);
    var width = height - Math.floor(randomInt(0, _this.settings.minSize) / 3);
    petal.style.background = "linear-gradient(".concat(_this.settings.gradientColorDegree, "deg, ").concat(_this.settings.gradientColorStart, ", ").concat(_this.settings.gradientColorEnd, ")");
    petal.style.webkitAnimation = animations;
    petal.style.animation = animations;
    petal.style.borderRadius = "".concat(randomInt(_this.settings.maxSize, _this.settings.maxSize + Math.floor(Math.random() * 10)), "px ").concat(randomInt(1, Math.floor(width / 4)), "px");
    petal.style.height = "".concat(height, "px");
    petal.style.left = "".concat(Math.random() * viewportWidth, "px");
    petal.style.marginTop = "".concat(-(Math.floor(Math.random() * 20) + 15), "px");
    petal.style.width = "".concat(width, "px");
    petal.style.top = '0'; // Ensure starting from top

    // Remove petals when animation ends (reached bottom of viewport)
    PrefixedEvent(petal, 'AnimationEnd', function () {
      if (checkInterval) clearInterval(checkInterval);
      petal.remove();
    }); // Remove petals that float out of the viewport during animation.

    // Check periodically if petal is out of viewport
    var checkInterval = setInterval(function () {
      var rect = petal.getBoundingClientRect();
      // Remove if below viewport bottom or completely outside viewport
      if (rect.top > viewportHeight || !elementInViewport(petal)) {
        clearInterval(checkInterval);
        petal.remove();
      }
    }, 100); // Add the petal to the target element.

    _this.el.appendChild(petal);
  };

  this.el.setAttribute('data-cherry-blossom-anim-id', window.requestAnimationFrame(this.createPetal));
};

CherryBlossom.prototype.start = function () {
  var animId = this.el.dataset.cherryBlossomAnimId;

  if (!animId) {
    this.el.setAttribute('data-cherry-blossom-anim-id', window.requestAnimationFrame(this.createPetal));
  } else {
    throw new Error('CherryBlossom is already running.');
  }
};

CherryBlossom.prototype.stop = function () {
  var _this2 = this;

  var graceful = arguments.length > 0 && arguments[0] !== undefined ? arguments[0] : false;
  var animId = this.el.dataset.cherryBlossomAnimId;

  if (animId) {
    window.cancelAnimationFrame(parseInt(animId));
    this.el.setAttribute('data-cherry-blossom-anim-id', '');
  } // Remove all current blossoms at once.
  // You can also set 'graceful' to true to stop new petals from being created.
  // This way the petals won't be removed abruptly.


  if (!graceful) {
    setTimeout(function () {
      var petals = document.getElementsByClassName(_this2.settings.className);

      while (petals.length > 0) {
        petals[0].parentNode.removeChild(petals[0]);
      }
    }, this.settings.delay + 50);
  }
};