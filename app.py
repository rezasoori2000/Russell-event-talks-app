import re
import requests
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
from flask import Flask, jsonify, render_template

app = Flask(__name__)

def parse_entry_html(date_str, updated_str, content_html, entry_idx):
    if not content_html:
        return []
        
    soup = BeautifulSoup(content_html, 'html.parser')
    
    # Segment content into blocks starting with <h3>
    items = []
    current_type = None
    current_elements = []
    
    for child in soup.contents:
        # Skip empty text
        if isinstance(child, str) and not child.strip():
            continue
            
        if child.name == 'h3':
            # Save the previous item before starting a new one
            if current_elements or current_type:
                has_content = any(not isinstance(el, str) or el.strip() for el in current_elements)
                if has_content or current_type:
                    items.append({
                        'type': current_type or 'Update',
                        'elements': current_elements
                    })
            current_type = child.get_text(strip=True)
            current_elements = []
        else:
            current_elements.append(child)
            
    # Append the last one
    if current_elements or current_type:
        has_content = any(not isinstance(el, str) or el.strip() for el in current_elements)
        if has_content or current_type:
            items.append({
                'type': current_type or 'Update',
                'elements': current_elements
            })
            
    # If no items were created (e.g. no <h3> tags but content exists)
    if not items and soup.get_text(strip=True):
        items.append({
            'type': 'Update',
            'elements': list(soup.contents)
        })
        
    parsed_items = []
    for idx, item in enumerate(items):
        item_html_str = "".join(str(el) for el in item['elements']).strip()
        item_soup = BeautifulSoup(item_html_str, 'html.parser')
        
        # Extract text and handle links for clean text conversion
        text_parts = []
        for p in item_soup.find_all(['p', 'li']):
            p_text = ""
            for node in p.contents:
                if node.name == 'a':
                    href = node.get('href', '')
                    node_text = node.get_text(strip=True)
                    if href:
                        p_text += f"{node_text} ({href})"
                    else:
                        p_text += node_text
                elif node.name is not None:
                    p_text += node.get_text()
                else:
                    p_text += str(node)
            text_parts.append(p_text.strip())
            
        if not text_parts:
            content_text = item_soup.get_text(separator=' ', strip=True)
        else:
            content_text = "\n\n".join(text_parts)
            
        # Clean up whitespace
        content_text = re.sub(r'\s+', ' ', content_text).strip()
        
        parsed_items.append({
            'id': f"{entry_idx}_{idx}",
            'date': date_str,
            'date_iso': updated_str,
            'type': item['type'],
            'content_html': item_html_str,
            'content_text': content_text
        })
        
    return parsed_items

def fetch_and_parse_feed():
    url = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
    response = requests.get(url, timeout=15)
    response.raise_for_status()
    
    # Parse XML
    root = ET.fromstring(response.content)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    feed_title_el = root.find('atom:title', ns)
    feed_title = feed_title_el.text if feed_title_el is not None else "BigQuery - Release Notes"
    
    entries = root.findall('atom:entry', ns)
    all_notes = []
    
    for entry_idx, entry in enumerate(entries):
        title_el = entry.find('atom:title', ns)
        updated_el = entry.find('atom:updated', ns)
        content_el = entry.find('atom:content', ns)
        
        date_str = title_el.text if title_el is not None else "Unknown Date"
        updated_str = updated_el.text if updated_el is not None else ""
        content_html = content_el.text if content_el is not None else ""
        
        parsed_items = parse_entry_html(date_str, updated_str, content_html, entry_idx)
        all_notes.extend(parsed_items)
        
    return feed_title, all_notes

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/notes')
def get_notes():
    try:
        title, notes = fetch_and_parse_feed()
        return jsonify({
            'status': 'success',
            'title': title,
            'notes': notes
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)
