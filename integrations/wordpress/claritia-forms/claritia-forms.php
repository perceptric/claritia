<?php
/**
 * Plugin Name: Claritia Forms
 * Description: Show your Claritia forms on your WordPress site. Add [claritia form="your-form-id"] to any page, or set a default form under Settings, Claritia.
 * Version: 1.0.0
 * Author: Claritia
 * License: GPL-2.0-or-later
 * Requires at least: 5.8
 * Requires PHP: 7.4
 */

if (!defined('ABSPATH')) {
    exit;
}

const CLARITIA_FORMS_SCRIPT = 'https://app.tryclaritia.com/forms/v1.js';

/** A form id: letters, digits, dashes and underscores only. */
function claritia_forms_clean_id($id) {
    return preg_replace('/[^A-Za-z0-9_-]/', '', (string) $id);
}

function claritia_forms_enqueue() {
    wp_enqueue_script('claritia-forms', CLARITIA_FORMS_SCRIPT, array(), null, array('strategy' => 'async', 'in_footer' => true));
}

/** [claritia form="id"]: the form, where the shortcode is. Without an id, the default form from the settings. */
function claritia_forms_shortcode($atts) {
    $atts = shortcode_atts(array('form' => get_option('claritia_forms_default', '')), $atts, 'claritia');
    $id = claritia_forms_clean_id($atts['form']);
    if ($id === '') {
        return '';
    }
    claritia_forms_enqueue();
    return '<claritia-form form-id="' . esc_attr($id) . '"></claritia-form>';
}
add_shortcode('claritia', 'claritia_forms_shortcode');

function claritia_forms_settings() {
    register_setting('claritia_forms', 'claritia_forms_default', array('type' => 'string', 'sanitize_callback' => 'claritia_forms_clean_id', 'default' => ''));
    add_settings_section('claritia_forms_main', '', '__return_false', 'claritia-forms');
    add_settings_field('claritia_forms_default', 'Form ID', function () {
        printf('<input type="text" name="claritia_forms_default" value="%s" class="regular-text" />', esc_attr(get_option('claritia_forms_default', '')));
    }, 'claritia-forms', 'claritia_forms_main');
}
add_action('admin_init', 'claritia_forms_settings');

function claritia_forms_menu() {
    add_options_page('Claritia', 'Claritia', 'manage_options', 'claritia-forms', function () {
        echo '<div class="wrap"><h1>Claritia</h1><form method="post" action="options.php">';
        settings_fields('claritia_forms');
        do_settings_sections('claritia-forms');
        submit_button();
        echo '</form></div>';
    });
}
add_action('admin_menu', 'claritia_forms_menu');
