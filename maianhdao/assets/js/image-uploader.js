(function ($) {
    $.fn.imageUploader = function (options) {
        let defaults = {
            preloaded: [],
            imagesInputName: 'images',
            preloadedInputName: 'preloaded',
            label: 'Kéo thả hoặc ấn vào để tải hình lên'
        };
        let plugin = this;
        plugin.settings = {};
        plugin.init = function () {
            plugin.settings = $.extend(plugin.settings, defaults, options);
            plugin.each(function (i, wrapper) {
                let $container = createContainer();
                $(wrapper).append($container);
                $container.on("dragover", fileDragHover.bind($container));
                $container.on("dragleave", fileDragHover.bind($container));
                $container.on("drop", fileSelectHandler.bind($container));
                if (plugin.settings.preloaded.length) {
                    $container.addClass('has-files');
                    let $uploadedContainer = $container.find('.uploaded');
                    for (let i = 0; i < plugin.settings.preloaded.length; i++) {
                        $uploadedContainer.append(createImg(plugin.settings.preloaded[i].src, plugin.settings.preloaded[i].id, true))
                    }
                }
            })
        };
        let dataTransfer = new DataTransfer();
        let createContainer = function () {
            let $container = $('<div>', {
                class: 'image-uploader'
            }),
                $input = $('<input>', {
                    type: 'file',
                    id: plugin.settings.imagesInputName + '-' + random(),
                    name: plugin.settings.imagesInputName + '[]',
                    multiple: ''
                }).appendTo($container),
                $uploadedContainer = $('<div>', {
                    class: 'uploaded'
                }).appendTo($container),
                $textContainer = $('<div>', {
                    class: 'upload-text'
                }).appendTo($container),
                // $i = $('<i>', {
                //     class: 'fa fa-times',
                //     text: 'cloud_upload'
                // }).appendTo($textContainer),
                $span = $('<span>', {
                    text: plugin.settings.label
                }).appendTo($textContainer);
            $container.on('click', function (e) {
                prevent(e);
                $input.trigger('click')
            });
            $input.on("click", function (e) {
                e.stopPropagation()
            });
            $input.on('change', fileSelectHandler.bind($container));
            return $container
        };
        let prevent = function (e) {
            e.preventDefault();
            e.stopPropagation()
        };
        let createImg = function (src, id, isPreload) {
            let $container = $('<div>', {
                class: 'uploaded-image'
            }),
                $img = $('<img>', {
                    src: src
                }).appendTo($container),
                $button = $('<button>', {
                    class: 'delete-image'
                }).appendTo($container),
                $i = $('<i>', {
                    class: 'fa fa-times',
                    text: ''
                }).appendTo($button);
            if (isPreload && plugin.settings.preloaded.length) {
                $container.attr('data-preloaded', !0);
                let $preloaded = $('<input>', {
                    type: 'hidden',
                    name: plugin.settings.preloadedInputName + '[]',
                    value: id
                }).appendTo($container)
            } else {
                $container.attr('data-index', id)
            }
            $container.on("click", function (e) {
                prevent(e)
            });
            $button.on("click", function (e) {
                prevent(e);
                if ($container.data('index') !== undefined) {
                    let index = parseInt($container.data('index'));
                    // $container.find('.uploaded-image[data-index]').each(function (i, cont) {
                    //     if (i > index) {
                    //         $(cont).attr('data-index', i - 1)
                    //     }
                    // });
                    dataTransfer.items.remove(index)
                    $input = $container.parents('.image-uploader').find('input[type="file"]');
                    $input.prop('files', dataTransfer.files)
                }
                $parent = $container.parents('.uploaded');
                $container.remove();
                if (!$parent.find('.uploaded-image').length) {
                    $parent.parents(".image-uploader").removeClass('has-files');
                }
            });
            return $container
        };
        let fileDragHover = function (e) {
            prevent(e);
            if (e.type === "dragover") {
                $(this).addClass('drag-over')
            } else {
                $(this).removeClass('drag-over')
            }
        };
        let fileSelectHandler = function (e) {
            prevent(e);
            let $container = $(this);
            $container.removeClass('drag-over');
            let files = e.target.files || e.originalEvent.dataTransfer.files;
            setPreview($container, files)
        };
        let resizeImage = function (file, maxSize) {
            return new Promise((resolve, reject) => {
                // Check if file is an image
                if (!file.type.match(/image.*/)) {
                    resolve(file);
                    return;
                }

                let reader = new FileReader();
                reader.onload = function (e) {
                    let img = new Image();
                    img.onload = function () {
                        let canvas = document.createElement('canvas');
                        let ctx = canvas.getContext('2d');
                        
                        let width = img.width;
                        let height = img.height;
                        
                        // Calculate new dimensions
                        if (width > maxSize || height > maxSize) {
                            if (width > height) {
                                height = Math.round((height * maxSize) / width);
                                width = maxSize;
                            } else {
                                width = Math.round((width * maxSize) / height);
                                height = maxSize;
                            }
                        }
                        
                        canvas.width = width;
                        canvas.height = height;
                        
                        // Draw resized image
                        ctx.drawImage(img, 0, 0, width, height);
                        
                        // Convert canvas to blob
                        canvas.toBlob(function (blob) {
                            // Create new file from blob
                            let resizedFile = new File([blob], file.name, {
                                type: file.type,
                                lastModified: Date.now()
                            });
                            resolve(resizedFile);
                        }, file.type, 0.9); // 0.9 quality for JPEG
                    };
                    img.onerror = reject;
                    img.src = e.target.result;
                };
                reader.onerror = reject;
                reader.readAsDataURL(file);
            });
        };

        let setPreview = function ($container, files) {
            $container.addClass('has-files');
            let $uploadedContainer = $container.find('.uploaded'),
                $input = $container.find('input[type="file"]');
            
            // Process files sequentially with resize
            let processFiles = async function() {
                for (let i = 0; i < files.length; i++) {
                    try {
                        let resizedFile = await resizeImage(files[i], 1000);
                        dataTransfer.items.add(resizedFile);
                        $uploadedContainer.append(createImg(URL.createObjectURL(resizedFile), dataTransfer.items.length - 1, false));
                    } catch (error) {
                        console.error('Error resizing image:', error);
                        // Fallback to original file if resize fails
                        dataTransfer.items.add(files[i]);
                        $uploadedContainer.append(createImg(URL.createObjectURL(files[i]), dataTransfer.items.length - 1, false));
                    }
                }
                $input.prop('files', dataTransfer.files);
            };
            
            processFiles();
        };
        let random = function () {
            return Date.now() + Math.floor((Math.random() * 100) + 1)
        };
        this.init();
        return this
    }
}(jQuery))